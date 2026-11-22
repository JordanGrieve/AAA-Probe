package dev.probe.guard;

import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Decides whether the hosted scanner may load a URL, and gives back the one form of it that is
 * stored, cached on and loaded. The API checks every submitted URL and the worker checks it
 * again just before it starts the browser, because what a name resolves to can change.
 *
 * <p>HANDOFF §9: "Resolve the hostname and reject private, loopback, link-local and metadata
 * addresses. Check the resolved IP, not the string." This is the one place that rule lives;
 * S2 hardens it here rather than adding a second check somewhere else.
 *
 * <p><b>Known gap (S2/S3): DNS rebinding.</b> The address checked here is not necessarily the
 * one Chromium connects to: Chromium resolves the name again itself, and a hostile DNS server
 * can answer with a public address now and a private one a moment later. Redirects and
 * subresources are not checked here either. Interception in the worker (S2) and a filtering
 * egress proxy (S3) close this. No public URL until they are in place.
 *
 * <p>The CLI does not use this class: it scans whatever its own user points it at, including
 * localhost and files, on their own machine.
 */
@Component
@Profile({"api", "worker"})
public class UrlGuard {

    /** Ports a scan may use. A port is a way to reach internal services; ordinary sites need these two. */
    private static final Set<Integer> PORTS = Set.of(80, 443);
    private static final Set<String> SCHEMES = Set.of("http", "https");
    /** Longer URLs are almost always junk, and the URL is stored and echoed back. */
    static final int MAX_LENGTH = 2048;

    /** Why a URL was refused. The names are the API's {@code error} codes. */
    public enum Reason {
        INVALID_URL("invalid-url"),
        BLOCKED_ADDRESS("blocked-address");

        private final String code;

        Reason(String code) {
            this.code = code;
        }

        public String code() {
            return code;
        }
    }

    /**
     * A refused URL, with a sentence for the person who sent it. It extends RuntimeException
     * (an "unchecked" exception), so callers need not declare it; the API turns it into a 400.
     */
    public static final class Rejected extends RuntimeException {
        private static final long serialVersionUID = 1L;
        private final Reason reason;

        Rejected(Reason reason, String message) {
            super(message);
            this.reason = reason;
        }

        public Reason reason() {
            return reason;
        }
    }

    /**
     * Looks a host name up. An interface with one method, so a test can pass a lambda that
     * answers without real DNS. {@code InetAddress::getAllByName} is the real lookup; given an
     * address literal such as {@code 10.0.0.1} it parses it and does no lookup at all.
     */
    @FunctionalInterface
    public interface Resolver {
        InetAddress[] resolve(String host) throws UnknownHostException;
    }

    private final Resolver resolver;

    /** The real one, with the system's DNS. {@code @Autowired} marks this as the constructor Spring uses. */
    @Autowired
    public UrlGuard() {
        this(InetAddress::getAllByName);
    }

    public UrlGuard(Resolver resolver) {
        this.resolver = resolver;
    }

    /**
     * Returns the URL in its normal form if a scan may load it.
     *
     * @throws Rejected if it is not an http(s) URL on port 80 or 443, its host does not
     *     resolve, or any address it resolves to is one a scan must never reach
     */
    public URI check(String raw) {
        URI url = parse(raw);
        InetAddress[] addresses;
        try {
            addresses = resolver.resolve(url.getHost());
        } catch (UnknownHostException e) {
            throw new Rejected(Reason.INVALID_URL, "Couldn't find a site called " + url.getHost() + ".");
        }
        // Every address, not just the first: a name can list a public and a private one, and
        // the browser may pick either.
        for (InetAddress address : addresses) {
            Optional<String> why = blocked(address);
            if (why.isPresent()) {
                throw new Rejected(Reason.BLOCKED_ADDRESS,
                        url.getHost() + " points to " + why.get() + ", which Probe doesn't scan.");
            }
        }
        return url;
    }

    /** The checks that need no DNS: shape, scheme, port, and the normal form. */
    static URI parse(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new Rejected(Reason.INVALID_URL, "Enter the address of a web page, starting with https://.");
        }
        if (raw.length() > MAX_LENGTH) {
            throw new Rejected(Reason.INVALID_URL, "That address is longer than " + MAX_LENGTH + " characters.");
        }
        URI uri;
        try {
            uri = new URI(raw.strip());
        } catch (URISyntaxException e) {
            throw new Rejected(Reason.INVALID_URL, "That isn't a web address Probe can read.");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!SCHEMES.contains(scheme)) {
            throw new Rejected(Reason.INVALID_URL, "Only http:// and https:// addresses can be scanned.");
        }
        // getHost() is null when the part after // is not a valid host name (for example "a_b").
        if (uri.getHost() == null || uri.isOpaque()) {
            throw new Rejected(Reason.INVALID_URL, "That address has no site name in it.");
        }
        if (uri.getRawUserInfo() != null) {
            throw new Rejected(Reason.INVALID_URL, "Addresses with a user name or password in them can't be scanned.");
        }
        if (uri.getPort() != -1 && !PORTS.contains(uri.getPort())) {
            throw new Rejected(Reason.INVALID_URL, "Only the standard ports (80 and 443) can be scanned.");
        }
        return normalise(uri);
    }

    /**
     * The form that is stored and cached on: scheme and host in lower case, the scheme's own
     * port left out, an empty path as "/", and no fragment (the part after #, which never
     * reaches the server). The query is kept, since it can change the page.
     */
    public static URI normalise(URI uri) {
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        int port = uri.getPort();
        boolean defaultPort = port == -1 || (scheme.equals("http") && port == 80) || (scheme.equals("https") && port == 443);
        String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
        String query = uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery();
        return URI.create(scheme + "://" + uri.getHost().toLowerCase(Locale.ROOT) + (defaultPort ? "" : ":" + port) + path + query);
    }

    /**
     * A range of addresses written as CIDR ("10.0.0.0/8": the first 8 bits must match).
     *
     * @param why how the refusal describes it
     */
    private record Range(byte[] prefix, int bits, String why) {

        static Range of(String cidr, String why) {
            int slash = cidr.indexOf('/');
            try {
                // An address literal is parsed, never looked up, so this does no DNS.
                byte[] prefix = InetAddress.getByName(cidr.substring(0, slash)).getAddress();
                return new Range(prefix, Integer.parseInt(cidr.substring(slash + 1)), why);
            } catch (UnknownHostException e) {
                throw new IllegalArgumentException(cidr, e);
            }
        }

        boolean contains(byte[] address) {
            if (address.length != prefix.length) {
                return false;
            }
            for (int bit = 0; bit < bits; bit++) {
                // Byte bit/8, then bit (7 - bit%8) within it, counting from the left.
                int mask = 0x80 >> (bit % 8);
                if ((address[bit / 8] & mask) != (prefix[bit / 8] & mask)) {
                    return false;
                }
            }
            return true;
        }
    }

    /**
     * Addresses a scan must never reach. Sources: IANA's special-purpose address registries
     * (RFC 6890 and its updates). The cloud metadata services (169.254.169.254 on GCP and
     * others, fd00:ec2::254 on AWS) sit inside the link-local and unique-local ranges.
     *
     * <p>IPv4-mapped IPv6 addresses ({@code ::ffff:10.0.0.1}) need no entry: Java turns them
     * into the IPv4 address they carry, which is then checked against the IPv4 ranges.
     */
    private static final List<Range> BLOCKED = List.of(
            Range.of("0.0.0.0/8", "a 'this network' address"),
            Range.of("10.0.0.0/8", "a private address"),
            Range.of("100.64.0.0/10", "a carrier-grade NAT address"),
            Range.of("127.0.0.0/8", "a loopback address"),
            Range.of("169.254.0.0/16", "a link-local address (this includes cloud metadata services)"),
            Range.of("172.16.0.0/12", "a private address"),
            Range.of("192.0.0.0/24", "a reserved address"),
            Range.of("192.0.2.0/24", "a documentation address"),
            Range.of("192.168.0.0/16", "a private address"),
            Range.of("198.18.0.0/15", "a benchmarking address"),
            Range.of("198.51.100.0/24", "a documentation address"),
            Range.of("203.0.113.0/24", "a documentation address"),
            Range.of("224.0.0.0/4", "a multicast address"),
            Range.of("240.0.0.0/4", "a reserved address"),
            // The first 96 bits zero: ::, ::1 and the old IPv4-compatible form (::10.0.0.1).
            Range.of("::/96", "a loopback or unspecified address"),
            Range.of("fe80::/10", "a link-local address"),
            Range.of("fec0::/10", "a site-local address"),
            Range.of("fc00::/7", "a private (unique-local) address, which includes cloud metadata services"),
            Range.of("ff00::/8", "a multicast address"),
            Range.of("2001:db8::/32", "a documentation address"));

    /** IPv6 ranges that carry an IPv4 address inside them, which must itself be allowed. */
    private static final Range NAT64 = Range.of("64:ff9b::/96", "");
    private static final Range SIX_TO_FOUR = Range.of("2002::/16", "");

    /** Why this address is refused, or empty if a scan may reach it. */
    static Optional<String> blocked(InetAddress address) {
        byte[] bytes = address.getAddress();
        for (Range range : BLOCKED) {
            if (range.contains(bytes)) {
                return Optional.of(range.why());
            }
        }
        if (address instanceof Inet6Address) {
            // NAT64 puts the IPv4 address in the last 4 bytes, 6to4 in bytes 2 to 5.
            if (NAT64.contains(bytes)) {
                return blocked(ipv4(Arrays.copyOfRange(bytes, 12, 16)));
            }
            if (SIX_TO_FOUR.contains(bytes)) {
                return blocked(ipv4(Arrays.copyOfRange(bytes, 2, 6)));
            }
        }
        return Optional.empty();
    }

    private static Inet4Address ipv4(byte[] four) {
        try {
            return (Inet4Address) InetAddress.getByAddress(four);
        } catch (UnknownHostException e) {
            throw new IllegalStateException("4 bytes are always an IPv4 address", e);
        }
    }
}
