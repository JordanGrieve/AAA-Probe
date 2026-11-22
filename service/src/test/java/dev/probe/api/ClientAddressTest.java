package dev.probe.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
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
