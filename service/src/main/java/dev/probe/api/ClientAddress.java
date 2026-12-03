package dev.probe.api;

import jakarta.servlet.http.HttpServletRequest;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Works out who sent a request, for the rate limit.
 *
 * <p><b>The trust model.</b> The address the TCP connection came from (the "peer") cannot be
 * forged, but behind Cloud Run it is always Google's front end, not the visitor. The front end
 * adds the visitor's address to the end of the {@code X-Forwarded-For} header. Anything earlier
 * in that header came from the client and may be invented, so it is never used. Each proxy we
 * run in front of the API (Cloud Run's front end, and a load balancer if one is added) appends
 * one or more entries, so the visitor's address is a known number of places from the end:
 * {@code probe.api.trusted-proxy-hops}.
 * <ul>
 *   <li>0 (the default): ignore the header and use the peer. Safe anywhere, because nothing a
 *       client sends is believed; behind Cloud Run every visitor then shares one limit, which
 *       fails closed rather than open.</li>
 *   <li>1: Cloud Run on its own (its front end appends the visitor's address). The visitor is
 *       the last entry.</li>
 *   <li>2: a Google load balancer in front of Cloud Run, which appends the visitor and then its
 *       own address. Check this on the real deploy (S3) by logging the header once.</li>
 * </ul>
 * Setting it higher than the number of proxies really there would let a client choose its own
 * address, so it must match the deploy. If the header is missing, too short or not an address,
 * the peer is used.
 *
 * <p>IPv6 visitors are counted by their /64 network, not their full address: one connection
 * usually has a whole /64 to itself and could rotate through it to dodge a per-address limit.
 * New scans also count against a looser limit for the whole network ({@link #network}: an IPv4
 * /24, an IPv6 /48), so someone holding a block of addresses can't multiply their scans by it.
 */
@Component
@Profile("api")
class ClientAddress {

    private final int trustedProxyHops;

    ClientAddress(@Value("${probe.api.trusted-proxy-hops}") int trustedProxyHops) {
        if (trustedProxyHops < 0) {
            throw new IllegalArgumentException("probe.api.trusted-proxy-hops must be 0 or more");
        }
        this.trustedProxyHops = trustedProxyHops;
    }

    /** The key the rate limit counts this request against. */
    String of(HttpServletRequest request) {
        return key(client(request));
    }

    /**
     * The visitor's own address, written out in full (an IPv6 one too), or null when what the
     * trust model picks isn't an address. For the bot check, which passes it to Cloudflare.
     */
    String visitor(HttpServletRequest request) {
        InetAddress parsed = parse(client(request));
        return parsed == null ? null : parsed.getHostAddress();
    }

    /** What the trust model picks as the client: an entry of X-Forwarded-For, or the peer. */
    private String client(HttpServletRequest request) {
        String peer = request.getRemoteAddr();
        if (trustedProxyHops == 0) {
            return peer;
        }
        // The header may be sent more than once; together they form one list, in order.
        List<String> entries = new ArrayList<>();
        for (String header : Collections.list(request.getHeaders("X-Forwarded-For"))) {
            for (String entry : header.split(",")) {
                if (!entry.isBlank()) {
                    entries.add(entry.strip());
                }
            }
        }
        String client = entries.size() < trustedProxyHops ? peer : entries.get(entries.size() - trustedProxyHops);
        // Off unless the log level of this class is DEBUG: for checking the real deploy once
        // (deploy/README.md, "Checking X-Forwarded-For"). Even then it names networks (/24, /48),
        // never a visitor's full address, which is personal data; the network is enough to see
        // which entry was counted.
        if (log.isDebugEnabled()) {
            log.debug("X-Forwarded-For {} from peer {}: counted as {}", entries.stream().map(ClientAddress::network).toList(),
                    network(peer), network(client));
        }
        return client;
    }

    /** The key of this request's network, for the shared per-network limit (see {@link #network}). */
    String networkOf(HttpServletRequest request) {
        return network(client(request));
    }

    /**
     * The network an address belongs to, for a looser limit shared by everyone in it: an IPv4
     * address's /24 ("203.0.113.0/24"), an IPv6 address's /48 ("2001:db8:1::/48", what one site
     * or customer is usually given), and anything that is not an address as "unknown".
     */
    static String network(String address) {
        InetAddress parsed = parse(address);
        if (parsed == null) {
            return "unknown";
        }
        byte[] bytes = parsed.getAddress();
        if (parsed instanceof Inet6Address) {
            return String.format("%x:%x:%x::/48", word(bytes, 0), word(bytes, 2), word(bytes, 4));
        }
        return (bytes[0] & 0xff) + "." + (bytes[1] & 0xff) + "." + (bytes[2] & 0xff) + ".0/24";
    }

    private static final Logger log = LoggerFactory.getLogger(ClientAddress.class);

    /**
     * An IPv4 address as it is, an IPv6 address as its /64 network ("2001:db8:1:2::/64"), and
     * anything that is not an address as "unknown" (so it shares one limit, rather than every
     * invented string getting its own).
     */
    static String key(String address) {
        InetAddress parsed = parse(address);
        if (parsed == null) {
            return "unknown";
        }
        if (parsed instanceof Inet6Address) {
            byte[] bytes = parsed.getAddress();
            return String.format("%x:%x:%x:%x::/64", word(bytes, 0), word(bytes, 2), word(bytes, 4), word(bytes, 6));
        }
        return parsed.getHostAddress();
    }

    /** An address written out (IPv6 with or without brackets), or null for anything else. */
    private static InetAddress parse(String address) {
        if (address == null) {
            return null;
        }
        try {
            // ofLiteral only parses an address written out; it never looks a name up.
            return InetAddress.ofLiteral(address.startsWith("[") && address.endsWith("]")
                    ? address.substring(1, address.length() - 1) : address);
        } catch (IllegalArgumentException e) {
            // Not an address (an entry a client made up, say): the limits count it as "unknown",
            // one key everyone like it shares, and the bot check sends Cloudflare no address.
            return null;
        }
    }

    private static int word(byte[] bytes, int at) {
        return ((bytes[at] & 0xff) << 8) | (bytes[at + 1] & 0xff);
    }
}
