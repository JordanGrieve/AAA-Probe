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
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Decides whether the hosted scanner may load a URL, and gives back the one form of it that is
 * stored, cached on and loaded. The API checks every submitted URL and the worker checks it
 * again just before it starts the browser, because what a name resolves to can change.
 *
 * <p>HANDOFF §9: "Resolve the hostname and reject private, loopback, link-local and metadata
 * addresses. Check the resolved IP, not the string." This is the one place that rule lives:
 * the API's check of a submitted URL ({@link #check}), the worker's check of every request the
 * browser makes ({@link #checkRequest}) and of the address each one really connected to
 * ({@link #checkConnection}) all use the same ranges.
 *
 * <p><b>Known gap: DNS rebinding.</b> The address checked here is not necessarily the one the
 * connection goes to: the name is resolved again when the request is made, and a hostile DNS
 * server can answer with a public address now and a private one a moment later. The worker
 * checks the address each request really connected to, so the answer never reaches the page,
 * but by then the request has been sent. The filtering egress proxy (S3) closes this. No public
 * URL until it is in place.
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
    /** What the browser may ask for while it scans: the page's own schemes, and WebSockets. */
    private static final Set<String> REQUEST_SCHEMES = Set.of("http", "https", "ws", "wss");
    /** URLs the browser answers itself, without the network, so there is no address to check. */
    private static final Set<String> IN_BROWSER_SCHEMES = Set.of("data", "blob", "about");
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
        checkAddresses(url);
        return url;
    }

    /**
     * Checks one request the browser is about to make while it scans: the page itself, each
     * redirect, and every image, script, frame, fetch and WebSocket the page asks for. The same
     * rules as {@link #check(String)}, with three differences: there is no length limit (pages
     * often ask for long URLs), WebSockets ({@code ws:}, {@code wss:}) are checked as their
     * http(s) equivalent, and {@code data:}, {@code blob:} and {@code about:} URLs are allowed,
     * because they are made inside the browser and never reach the network.
     *
     * @throws Rejected if the browser must not make this request
     */
    public void checkRequest(String raw) {
        String scheme = raw == null ? "" : raw.substring(0, Math.max(0, raw.indexOf(':'))).toLowerCase(Locale.ROOT);
        if (IN_BROWSER_SCHEMES.contains(scheme)) {
            return;
        }
        checkAddresses(parse(raw, Integer.MAX_VALUE, REQUEST_SCHEMES));
    }

    /**
     * Checks the address a request really connected to, after the fact: the name may have
     * resolved to a public address for {@link #checkRequest} and to a private one a moment later
     * for the connection (DNS rebinding). Takes an address literal only; never looks anything up.
     *
     * @throws Rejected if the answer came from an address or port a scan must never reach
     */
    public void checkConnection(String ipAddress, int port) {
        InetAddress address;
        try {
            // ofLiteral parses an address written out ("10.0.0.1", "::1") and never does DNS.
            address = InetAddress.ofLiteral(ipAddress);
        } catch (IllegalArgumentException e) {
            throw new Rejected(Reason.BLOCKED_ADDRESS, "The page's server reported an address WCAG Checker couldn't read.");
        }
        Optional<String> why = blocked(address);
        if (why.isPresent()) {
            throw new Rejected(Reason.BLOCKED_ADDRESS, "The connection went to " + why.get() + ", which WCAG Checker doesn't scan.");
        }
        if (!PORTS.contains(port)) {
            throw new Rejected(Reason.INVALID_URL, "The connection went to port " + port + "; only 80 and 443 can be scanned.");
        }
    }

    /** Resolves the URL's host and refuses it if any address is one a scan must never reach. */
    private void checkAddresses(URI url) {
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
                        url.getHost() + " points to " + why.get() + ", which WCAG Checker doesn't scan.");
            }
        }
    }

    /**
     * The URL's normal form, after the checks that need no DNS: shape, scheme, port, spelling,
     * and an address written out. The API uses it to find a cached audit before it spends a DNS
     * lookup or a rate-limit token; {@link #check(String)} must still pass before anything is
     * queued.
     *
     * @throws Rejected if the URL is not one a scan may load, whatever its host resolves to
     */
    public URI normalForm(String raw) {
        return parse(raw);
    }

    static URI parse(String raw) {
        return parse(raw, MAX_LENGTH, SCHEMES);
    }

    private static URI parse(String raw, int maxLength, Set<String> schemes) {
        if (raw == null || raw.isBlank()) {
            throw new Rejected(Reason.INVALID_URL, "Enter the address of a web page, starting with https://.");
        }
        if (raw.length() > maxLength) {
            throw new Rejected(Reason.INVALID_URL, "That address is longer than " + maxLength + " characters.");
        }
        URI uri;
        try {
            uri = new URI(raw.strip());
        } catch (URISyntaxException e) {
            throw new Rejected(Reason.INVALID_URL, "That isn't a web address WCAG Checker can read.");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!schemes.contains(scheme)) {
            throw new Rejected(Reason.INVALID_URL, "Only http:// and https:// addresses can be scanned.");
        }
        if (uri.isOpaque()) {
            throw new Rejected(Reason.INVALID_URL, "That address has no site name in it.");
        }
        if (uri.getRawUserInfo() != null) {
            // Also catches http://example.com@10.0.0.1/, where the site is really 10.0.0.1.
            throw new Rejected(Reason.INVALID_URL, "Addresses with a user name or password in them can't be scanned.");
        }
        // getHost() is null when the part after // is not a valid host name (for example "a_b",
        // "127.1" or "0x7f.0.0.1"). The authority is that part, as written.
        String host = uri.getHost();
        if (host == null && uri.getRawAuthority() != null) {
            if (uri.getRawAuthority().contains("@")) {
                throw new Rejected(Reason.INVALID_URL, "Addresses with a user name or password in them can't be scanned.");
            }
            host = uri.getRawAuthority().replaceFirst(":[0-9]*$", "");
        }
        if (host == null || host.isEmpty()) {
            throw new Rejected(Reason.INVALID_URL, "That address has no site name in it.");
        }
        checkHostSpelling(host.toLowerCase(Locale.ROOT));
        if (uri.getHost() == null) {
            throw new Rejected(Reason.INVALID_URL, "That address has no site name in it.");
        }
        // An address written out needs no lookup, so it is checked here, before the port: a
        // private address is refused as one whatever port it is on.
        String literal = uri.getHost().startsWith("[") ? uri.getHost().substring(1, uri.getHost().length() - 1) : uri.getHost();
        if (uri.getHost().startsWith("[") || PLAIN_IPV4.matcher(literal).matches()) {
            Optional<String> why = blocked(InetAddress.ofLiteral(literal));
            if (why.isPresent()) {
                throw new Rejected(Reason.BLOCKED_ADDRESS, literal + " points to " + why.get() + ", which WCAG Checker doesn't scan.");
            }
        }
        if (uri.getPort() != -1 && !PORTS.contains(uri.getPort())) {
            throw new Rejected(Reason.INVALID_URL, "Only the standard ports (80 and 443) can be scanned.");
        }
        return normalise(uri);
    }

    /**
     * Refuses host names that Java and the browser would read differently, before any lookup.
     *
     * <p>Browsers read a host whose last part is a number as an IPv4 address, and accept odd
     * spellings of it: {@code 2130706433}, {@code 0x7f.1}, {@code 127.1} and {@code 0177.0.0.1}
     * all mean 127.0.0.1 to Chromium. Java reads some of them differently ({@code 0177} as 177,
     * not octal 127), so the address Java checked would not be the one Chromium connects to.
     * Only the plain form, four decimal numbers from 0 to 255 with no leading zeros, is accepted.
     *
     * <p>{@code localhost} and every name under {@code .localhost} are refused by name, because
     * Chromium answers them with a loopback address itself, without asking DNS.
     */
    private static void checkHostSpelling(String host) {
        if (host.startsWith("[")) {
            // An IPv6 literal. A zone ("%eth0") names one of this machine's network interfaces.
            if (host.contains("%")) {
                throw new Rejected(Reason.INVALID_URL, "That address names a network interface, which WCAG Checker doesn't scan.");
            }
            return;
        }
        String name = host.endsWith(".") ? host.substring(0, host.length() - 1) : host;
        if (name.equals("localhost") || name.endsWith(".localhost")) {
            throw new Rejected(Reason.BLOCKED_ADDRESS, host + " is the scanner's own machine, which WCAG Checker doesn't scan.");
        }
        String last = name.substring(name.lastIndexOf('.') + 1);
        boolean looksLikeAnAddress = NUMERIC_LABEL.matcher(last).matches();
        if (looksLikeAnAddress && !PLAIN_IPV4.matcher(name).matches()) {
            throw new Rejected(Reason.INVALID_URL,
                    "Write an IP address as four numbers from 0 to 255, like 93.184.215.14.");
        }
    }

    /** A host part that a browser reads as a number: decimal digits, or 0x and hex digits. */
    private static final Pattern NUMERIC_LABEL = Pattern.compile("[0-9]+|0x[0-9a-f]*");
    /** One number from 0 to 255 in plain decimal: no leading zero, no sign. */
    private static final String OCTET = "(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])";
    private static final Pattern PLAIN_IPV4 = Pattern.compile(OCTET + "(\\." + OCTET + "){3}");

    /**
     * The form that is stored and cached on: scheme and host in lower case, a trailing dot on the
     * host left out ({@code example.com.} is {@code example.com}), the scheme's own port left
     * out, an empty path as "/", and no fragment (the part after #, which never reaches the
     * server). The query is kept, since it can change the page.
     */
    public static URI normalise(URI uri) {
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        int port = uri.getPort();
        boolean secure = scheme.equals("https") || scheme.equals("wss");
        boolean defaultPort = port == -1 || (!secure && port == 80) || (secure && port == 443);
        String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
        String query = uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery();
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        if (host.endsWith(".")) {
            host = host.substring(0, host.length() - 1);
        }
        return URI.create(scheme + "://" + host + (defaultPort ? "" : ":" + port) + path + query);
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
     * into the IPv4 address they carry, which is then checked against the IPv4 ranges. The
     * IPv6 forms that carry an IPv4 address somewhere else are unwrapped in {@link #blocked}.
     * The order matters only for the wording: the first range that matches gives the reason.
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
            Range.of("192.88.99.0/24", "a reserved address"),
            Range.of("192.168.0.0/16", "a private address"),
            Range.of("198.18.0.0/15", "a benchmarking address"),
            Range.of("198.51.100.0/24", "a documentation address"),
            Range.of("203.0.113.0/24", "a documentation address"),
            Range.of("224.0.0.0/4", "a multicast address"),
            Range.of("255.255.255.255/32", "the broadcast address"),
            Range.of("240.0.0.0/4", "a reserved address"),
            // The first 96 bits zero: ::, ::1 and the old IPv4-compatible form (::10.0.0.1).
            Range.of("::/96", "a loopback or unspecified address"),
            Range.of("64:ff9b:1::/48", "a private NAT64 address"),
            Range.of("100::/64", "a discard address"),
            Range.of("2001:2::/48", "a benchmarking address"),
            Range.of("2001:10::/28", "a reserved address"),
            Range.of("2001:20::/28", "a reserved address"),
            Range.of("2001:db8::/32", "a documentation address"),
            Range.of("3fff::/20", "a documentation address"),
            Range.of("5f00::/16", "a reserved address"),
            Range.of("fe80::/10", "a link-local address"),
            Range.of("fec0::/10", "a site-local address"),
            Range.of("fc00::/7", "a private (unique-local) address, which includes cloud metadata services"),
            Range.of("ff00::/8", "a multicast address"));

    /** IPv6 ranges that carry an IPv4 address inside them, which must itself be allowed. */
    private static final Range NAT64 = Range.of("64:ff9b::/96", "");
    private static final Range SIX_TO_FOUR = Range.of("2002::/16", "");
    /** IPv4-translated (SIIT, RFC 2765): ::ffff:0:a.b.c.d. Unlike ::ffff:a.b.c.d, Java leaves it as IPv6. */
    private static final Range TRANSLATED = Range.of("::ffff:0:0:0/96", "");
    private static final Range TEREDO = Range.of("2001::/32", "");

    /** Why this address is refused, or empty if a scan may reach it. */
    static Optional<String> blocked(InetAddress address) {
        byte[] bytes = address.getAddress();
        for (Range range : BLOCKED) {
            if (range.contains(bytes)) {
                return Optional.of(range.why());
            }
        }
        if (address instanceof Inet6Address) {
            // NAT64 and SIIT put the IPv4 address in the last 4 bytes, 6to4 in bytes 2 to 5.
            if (NAT64.contains(bytes) || TRANSLATED.contains(bytes)) {
                return blocked(ipv4(Arrays.copyOfRange(bytes, 12, 16)));
            }
            if (SIX_TO_FOUR.contains(bytes)) {
                return blocked(ipv4(Arrays.copyOfRange(bytes, 2, 6)));
            }
            if (TEREDO.contains(bytes)) {
                // Teredo carries two: the server in bytes 4 to 7, and the client in the last 4
                // with every bit flipped (RFC 4380). Either one may be private.
                byte[] client = Arrays.copyOfRange(bytes, 12, 16);
                for (int i = 0; i < client.length; i++) {
                    client[i] = (byte) ~client[i];
                }
                return blocked(ipv4(Arrays.copyOfRange(bytes, 4, 8))).or(() -> blocked(ipv4(client)));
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
