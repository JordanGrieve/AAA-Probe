package dev.probe.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockHttpServletRequest;

/**
 * Who counts as the client, by the trust model in {@link ClientAddress}. Spring's
 * {@link MockHttpServletRequest} stands in for a real request: its remote address is the peer.
 */
class ClientAddressTest {

    @Test
    void withNoTrustedProxyTheHeaderIsIgnored() {
        ClientAddress clients = new ClientAddress(0);

        assertThat(clients.of(request("10.1.2.3", "203.0.113.5"))).isEqualTo("10.1.2.3");
    }

    @Test
    void withOneTrustedProxyTheLastEntryIsTheClient() {
        ClientAddress clients = new ClientAddress(1);

        assertThat(clients.of(request("10.1.2.3", "203.0.113.5"))).isEqualTo("203.0.113.5");
        assertThat(clients.of(request("10.1.2.3", "1.1.1.1, 8.8.8.8, 203.0.113.5"))).isEqualTo("203.0.113.5");
    }

    @Test
    void withTwoTrustedProxiesTheSecondFromTheEndIsTheClient() {
        ClientAddress clients = new ClientAddress(2);

        assertThat(clients.of(request("10.1.2.3", "1.1.1.1, 203.0.113.5, 130.211.0.1"))).isEqualTo("203.0.113.5");
    }

    @Test
    void severalHeadersAreReadAsOneListInOrder() {
        ClientAddress clients = new ClientAddress(1);
        MockHttpServletRequest request = request("10.1.2.3", "1.1.1.1");
        request.addHeader("X-Forwarded-For", "203.0.113.5");

        assertThat(clients.of(request)).isEqualTo("203.0.113.5");
    }

    /** Fewer entries than trusted proxies means a proxy was skipped: nothing in the header is believed. */
    @Test
    void aMissingOrShortHeaderFallsBackToThePeer() {
        ClientAddress clients = new ClientAddress(2);

        assertThat(clients.of(request("10.1.2.3", "203.0.113.5"))).isEqualTo("10.1.2.3");
        assertThat(clients.of(request("10.1.2.3", null))).isEqualTo("10.1.2.3");
    }

    /** The looser shared limit counts a whole network: an IPv4 /24, an IPv6 /48. */
    @Test
    void theNetworkIsTheSlash24OrTheSlash48() {
        assertThat(ClientAddress.network("203.0.113.5")).isEqualTo("203.0.113.0/24");
        assertThat(ClientAddress.network("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).isEqualTo("2001:db8:1::/48");
        assertThat(ClientAddress.network("[2001:db8::1]")).isEqualTo("2001:db8:0::/48");
        assertThat(ClientAddress.network("not an address")).isEqualTo("unknown");
        assertThat(new ClientAddress(1).networkOf(request("10.1.2.3", "198.51.100.77"))).isEqualTo("198.51.100.0/24");
    }

    @Test
    void ipv6IsCountedByItsSlash64() {
        assertThat(ClientAddress.key("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).isEqualTo("2001:db8:1:2::/64");
        assertThat(ClientAddress.key("[2001:db8::1]")).isEqualTo("2001:db8:0:0::/64");
        assertThat(ClientAddress.key("203.0.113.5")).isEqualTo("203.0.113.5");
    }

    /** Text that is not an address shares one key, so inventing strings never buys new limits. */
    @Test
    void anythingElseIsUnknownAndNeverLookedUp() {
        assertThat(ClientAddress.key("example.com")).isEqualTo("unknown");
        assertThat(ClientAddress.key("unknown")).isEqualTo("unknown");
        assertThat(new ClientAddress(1).of(request("10.1.2.3", "not-an-address"))).isEqualTo("unknown");
    }

    /**
     * The bot check tells Cloudflare the visitor's own address, picked the same way, in full (an
     * IPv6 one too, not its /64), or nothing when it isn't an address.
     */
    @Test
    void theVisitorsAddressIsTheFullOneOrNone() {
        ClientAddress clients = new ClientAddress(1);

        assertThat(clients.visitor(request("10.1.2.3", "1.1.1.1, 203.0.113.5"))).isEqualTo("203.0.113.5");
        assertThat(clients.visitor(request("10.1.2.3", "2001:db8:1:2:aaaa:bbbb:cccc:dddd"))).isEqualTo("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
        assertThat(clients.visitor(request("10.1.2.3", "[2001:db8::1]"))).isEqualTo("2001:db8:0:0:0:0:0:1");
        assertThat(clients.visitor(request("10.1.2.3", "not-an-address"))).isNull();
        assertThat(new ClientAddress(0).visitor(request("10.1.2.3", "203.0.113.5"))).isEqualTo("10.1.2.3");
    }

    /**
     * The production setting (application-prod.properties), on a request as Cloud Run delivers
     * it: Google's front end appends the address it saw to whatever X-Forwarded-For the visitor
     * sent, and the API's peer is Google's own. A visitor who writes their own entries must
     * still be counted by the address Google saw.
     */
    @Test
    void theProductionSettingCountsTheAddressCloudRunSaw() throws java.io.IOException {
        java.util.Properties prod = new java.util.Properties();
        try (java.io.InputStream in = ClientAddressTest.class.getResourceAsStream("/application-prod.properties")) {
            prod.load(in);
        }
        ClientAddress clients = new ClientAddress(Integer.parseInt(prod.getProperty("probe.api.trusted-proxy-hops")));

        assertThat(clients.of(request("169.254.1.1", "203.0.113.5"))).isEqualTo("203.0.113.5");
        assertThat(clients.of(request("169.254.1.1", "1.2.3.4, 5.6.7.8, 203.0.113.5"))).isEqualTo("203.0.113.5");
    }

    /**
     * The line that checks X-Forwarded-For on the real deploy (deploy/README.md, "Checking
     * X-Forwarded-For") is DEBUG, so off, but when it is on it still names networks only: a full
     * visitor address is personal data (ENGINEERING.md §8). The network is enough to see which
     * entry was counted. A Logback appender on this class's logger records what it would write.
     */
    @Test
    void theTrustCheckLogsNetworksNotAddresses() {
        Logger logger = (Logger) LoggerFactory.getLogger(ClientAddress.class);
        ListAppender<ILoggingEvent> lines = new ListAppender<>();
        lines.start();
        Level before = logger.getLevel();
        logger.addAppender(lines);
        logger.setLevel(Level.DEBUG);
        try {
            new ClientAddress(1).of(request("10.1.2.3", "198.51.100.77, 203.0.113.5, 2001:db8:1:2::9"));
        } finally {
            logger.setLevel(before);
            logger.detachAppender(lines);
        }

        assertThat(lines.list).extracting(ILoggingEvent::getFormattedMessage).containsExactly(
                "X-Forwarded-For [198.51.100.0/24, 203.0.113.0/24, 2001:db8:1::/48] from peer 10.1.2.0/24:"
                        + " counted as 2001:db8:1::/48");
    }

    @Test
    void aNegativeNumberOfProxiesIsAMistake() {
        assertThatThrownBy(() -> new ClientAddress(-1)).isInstanceOf(IllegalArgumentException.class);
    }

    private static MockHttpServletRequest request(String peer, String forwardedFor) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/v1/audits");
        request.setRemoteAddr(peer);
        if (forwardedFor != null) {
            request.addHeader("X-Forwarded-For", forwardedFor);
        }
        return request;
    }
}
