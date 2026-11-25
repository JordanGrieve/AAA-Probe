package dev.probe.guard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * The address rules, without real DNS: host names resolve through the map below, and address
 * literals are parsed (never looked up), so these tests need no network.
 *
 * <p>The refusals are grouped by kind of address, so that breaking one rule in {@link UrlGuard}
 * turns exactly one group red.
 */
class UrlGuardTest {

    private static final Map<String, String[]> DNS = Map.ofEntries(
            Map.entry("public.test", new String[] {"93.184.215.14"}),
            Map.entry("metadata.test", new String[] {"169.254.169.254"}),
            Map.entry("split.test", new String[] {"93.184.215.14", "10.0.0.7"}),
            Map.entry("v6.test", new String[] {"2606:2800:21f:cb07:6820:80da:af6b:8b2c"}),
            // Names that look harmless but point somewhere private: the check is on what a
            // name resolves to, never on how the name is spelt.
            Map.entry("loopback.test", new String[] {"127.0.0.1"}),
            Map.entry("router.test", new String[] {"192.168.1.1"}),
            Map.entry("cgnat.test", new String[] {"100.64.0.1"}),
            Map.entry("v6-loopback.test", new String[] {"::1"}),
            Map.entry("v6-private.test", new String[] {"fd12:3456::1"}),
            Map.entry("mapped.test", new String[] {"::ffff:10.0.0.1"}),
            Map.entry("nat64.test", new String[] {"64:ff9b::a9fe:a9fe"}));

    private final UrlGuard guard = new UrlGuard(host -> {
        String[] answers = DNS.get(host);
        if (answers == null) {
            // Not in the map: an address literal is parsed; any other name does not exist.
            if (host.matches("[0-9.]+") || host.startsWith("[")) {
                return InetAddress.getAllByName(host);
            }
            throw new UnknownHostException(host);
        }
        InetAddress[] addresses = new InetAddress[answers.length];
        for (int i = 0; i < answers.length; i++) {
            addresses[i] = InetAddress.getByName(answers[i]);
        }
        return addresses;
    });

    @ParameterizedTest
    @ValueSource(strings = {"http://127.0.0.1/", "http://127.1.2.3/", "http://[::1]/"})
    void refusesLoopback(String url) {
        assertBlocked(url);
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://10.0.0.1/", "http://10.255.255.255/", "http://172.16.0.1/", "http://172.31.255.255/",
        "http://192.168.1.1/", "http://[fc00::1]/", "http://[fd00:ec2::254]/", "http://[fec0::1]/"})
    void refusesPrivateAndUniqueLocal(String url) {
        assertBlocked(url);
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://100.64.0.1/", "http://100.127.255.255/"})
    void refusesCarrierGradeNat(String url) {
        assertBlocked(url);
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://169.254.169.254/latest/meta-data/", "http://169.254.0.1/", "http://[fe80::1]/",
        "http://[febf::1]/"})
    void refusesLinkLocalAndMetadata(String url) {
        assertBlocked(url);
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://0.0.0.0/", "http://0.1.2.3/", "http://[::]/", "http://255.255.255.255/",
        "http://224.0.0.1/", "http://239.255.255.250/", "http://[ff02::1]/"})
    void refusesUnspecifiedBroadcastAndMulticast(String url) {
        assertBlocked(url);
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://192.0.0.8/", "http://192.0.2.1/", "http://192.88.99.1/", "http://198.18.0.1/",
        "http://198.51.100.1/", "http://203.0.113.1/", "http://240.0.0.1/", "http://[2001:db8::1]/",
        "http://[3fff::1]/", "http://[100::1]/", "http://[2001:2::1]/", "http://[2001:10::1]/", "http://[5f00::1]/"})
    void refusesReservedAndDocumentationRanges(String url) {
        assertBlocked(url);
    }

    /** IPv6 addresses that carry a private IPv4 address inside them. */
    @ParameterizedTest
    @ValueSource(strings = {
        "http://[::ffff:127.0.0.1]/", "http://[::ffff:7f00:1]/", "http://[::ffff:169.254.169.254]/", // IPv4-mapped
        "http://[::127.0.0.1]/", "http://[::a00:1]/",                                                  // IPv4-compatible
        "http://[64:ff9b::a00:1]/", "http://[64:ff9b::127.0.0.1]/", "http://[64:ff9b:1::808:808]/",    // NAT64
        "http://[::ffff:0:a00:1]/",                                                                    // IPv4-translated
        "http://[2002:a00:1::]/", "http://[2002:a9fe:a9fe::1]/",                                       // 6to4
        "http://[2001:0:4136:e378::f5ff:fffe]/", "http://[2001:0:a00:1::f7f7:f7f7]/"})                 // Teredo
    void refusesIpv4WrappedInIpv6(String url) {
        assertBlocked(url);
    }

    /** Public-looking names whose DNS answer is private. The answer is what is checked. */
    @ParameterizedTest
    @ValueSource(strings = {"https://metadata.test/computeMetadata/v1/", "https://split.test/", "https://loopback.test/",
        "https://router.test/", "https://cgnat.test/", "https://v6-loopback.test/", "https://v6-private.test/",
        "https://mapped.test/", "https://nat64.test/"})
    void refusesNamesThatResolveToABlockedAddress(String url) {
        assertBlocked(url);
    }

    /**
     * {@code localhost} and {@code *.localhost} are refused by name: Chromium answers them with a
     * loopback address itself, without asking DNS, so a lookup here proves nothing.
     */
    @ParameterizedTest
    @ValueSource(strings = {"http://localhost/", "http://LOCALHOST/", "http://localhost./", "http://admin.localhost/",
        "http://a.b.localhost/"})
    void refusesLocalhostByName(String url) {
        assertBlocked(url);
    }

    /**
     * Ways of writing an IP address that Chromium reads as 127.0.0.1 (or another address) but
     * Java reads differently or not at all. They are refused before any lookup.
     */
    @ParameterizedTest
    @ValueSource(strings = {"http://2130706433/", "http://0177.0.0.1/", "http://0x7f.0.0.1/", "http://0x7f000001/",
        "http://127.1/", "http://127.0.1/", "http://010.0.0.1/", "http://1.2.3.4.5/", "http://example.123/",
        "http://127.0.0.1./", "http://0x7f.1:80/"})
    void refusesOddSpellingsOfAnAddress(String url) {
        assertInvalid(url);
    }

    /** Tricks that hide the real host: user info, a backslash, an interface zone. */
    @ParameterizedTest
    @ValueSource(strings = {"http://public.test@127.0.0.1/", "http://user:pass@public.test/", "http://public.test@127.1/",
        "http://127.0.0.1\\@public.test/", "http://[fe80::1%25eth0]/", "http://[fe80::1%eth0]/"})
    void refusesHostsHiddenBehindOtherText(String url) {
        assertInvalid(url);
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://public.test/", "http://93.184.215.14/", "http://172.32.0.1/",
        "http://172.15.255.255/", "http://100.128.0.1/", "https://v6.test/", "http://[64:ff9b::5db8:d70e]/",
        "http://[2002:808:808::1]/", "http://[::ffff:0:808:808]/", "http://[2001:0:4136:e378::f7f7:f7f7]/",
        "https://public.test./", "http://8.8.8.8/"})
    void allowsPublicAddresses(String url) {
        assertThat(guard.check(url)).isNotNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "not a url", "example.com", "ftp://public.test/", "file:///etc/passwd",
        "javascript:alert(1)", "mailto:a@public.test", "https://public.test:8080/", "https://public.test:22/",
        "https://no-such-host.test/", "http://a_b/", "ws://public.test/"})
    void refusesWhatIsNotAnHttpUrlOnAStandardPort(String url) {
        assertInvalid(url);
    }

    @Test
    void refusesAnOverlongUrl() {
        String url = "https://public.test/" + "a".repeat(UrlGuard.MAX_LENGTH);

        assertThatThrownBy(() -> guard.check(url)).isInstanceOf(UrlGuard.Rejected.class);
    }

    @Test
    void givesBackOneNormalForm() {
        assertThat(guard.check("HTTPS://Public.TEST:443#top")).hasToString("https://public.test/");
        assertThat(guard.check(" http://public.test:80/a/b?q=1#x ")).hasToString("http://public.test/a/b?q=1");
        assertThat(guard.check("https://public.test:80/")).hasToString("https://public.test:80/");
        assertThat(guard.check("https://public.test./x")).hasToString("https://public.test/x");
    }

    @Test
    void theRefusalSaysWhatTheAddressIs() {
        assertThatThrownBy(() -> guard.check("https://metadata.test/"))
                .hasMessage("metadata.test points to a link-local address (this includes cloud metadata services),"
                        + " which WCAG Checker doesn't scan.");
        assertThatThrownBy(() -> guard.check("http://0177.0.0.1/"))
                .hasMessage("Write an IP address as four numbers from 0 to 255, like 93.184.215.14.");
        // Refused for the zone itself, not because this machine happens to have no such interface.
        assertThatThrownBy(() -> guard.check("http://[fe80::1%25eth0]/"))
                .hasMessage("That address names a network interface, which WCAG Checker doesn't scan.");
    }

    // ---- Requests the browser makes while it scans --------------------------------------------

    @ParameterizedTest
    @ValueSource(strings = {"https://public.test/app.js", "wss://public.test/socket", "ws://93.184.215.14/",
        "data:image/png;base64,AAAA", "blob:https://public.test/0d1c", "about:blank", "about:srcdoc"})
    void aPageMayAskForPublicAddressesAndInBrowserUrls(String url) {
        assertThatCode(() -> guard.checkRequest(url)).doesNotThrowAnyException();
    }

    @Test
    void aPageMayAskForALongUrl() {
        String url = "https://public.test/collect?" + "a".repeat(UrlGuard.MAX_LENGTH * 2);

        assertThatCode(() -> guard.checkRequest(url)).doesNotThrowAnyException();
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://169.254.169.254/latest/meta-data/", "ws://127.0.0.1/", "wss://[::1]/",
        "https://router.test/admin", "http://localhost/", "ws://admin.localhost/", "http://2130706433/"})
    void aPageMayNotAskForABlockedAddress(String url) {
        assertThatThrownBy(() -> guard.checkRequest(url)).isInstanceOf(UrlGuard.Rejected.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"file:///etc/passwd", "ftp://public.test/", "chrome://settings/", "javascript:alert(1)",
        "https://public.test:8080/", "gopher://public.test/"})
    void aPageMayNotAskForOtherSchemesOrPorts(String url) {
        assertThatThrownBy(() -> guard.checkRequest(url))
                .isInstanceOfSatisfying(UrlGuard.Rejected.class,
                        r -> assertThat(r.reason()).isEqualTo(UrlGuard.Reason.INVALID_URL));
    }

    private void assertBlocked(String url) {
        assertThatThrownBy(() -> guard.check(url))
                .isInstanceOfSatisfying(UrlGuard.Rejected.class,
                        r -> assertThat(r.reason()).as(r.getMessage()).isEqualTo(UrlGuard.Reason.BLOCKED_ADDRESS));
    }

    private void assertInvalid(String url) {
        assertThatThrownBy(() -> guard.check(url))
                .isInstanceOfSatisfying(UrlGuard.Rejected.class,
                        r -> assertThat(r.reason()).as(r.getMessage()).isEqualTo(UrlGuard.Reason.INVALID_URL));
    }
}
