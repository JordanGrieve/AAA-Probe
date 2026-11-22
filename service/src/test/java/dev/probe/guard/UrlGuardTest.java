package dev.probe.guard;

import static org.assertj.core.api.Assertions.assertThat;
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
 */
class UrlGuardTest {

    private static final Map<String, String[]> DNS = Map.of(
            "public.test", new String[] {"93.184.215.14"},
            "metadata.test", new String[] {"169.254.169.254"},
            "split.test", new String[] {"93.184.215.14", "10.0.0.7"},
            "v6.test", new String[] {"2606:2800:21f:cb07:6820:80da:af6b:8b2c"});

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
    @ValueSource(strings = {
        "http://127.0.0.1/", "http://127.1.2.3/", "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/", "http://10.255.255.255/", "http://172.16.0.1/", "http://172.31.255.255/",
        "http://192.168.1.1/", "http://100.64.0.1/", "http://0.0.0.0/", "http://224.0.0.1/",
        "http://255.255.255.255/", "http://[::1]/", "http://[::]/", "http://[::ffff:127.0.0.1]/",
        "http://[::ffff:169.254.169.254]/", "http://[fe80::1]/", "http://[fd00:ec2::254]/", "http://[fc00::1]/",
        "http://[64:ff9b::a00:1]/", "http://[2002:a00:1::]/",
        "https://metadata.test/computeMetadata/v1/", "https://split.test/"})
    void refusesAddressesAScanMustNeverReach(String url) {
        assertThatThrownBy(() -> guard.check(url))
                .isInstanceOfSatisfying(UrlGuard.Rejected.class,
                        r -> assertThat(r.reason()).isEqualTo(UrlGuard.Reason.BLOCKED_ADDRESS));
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://public.test/", "http://93.184.215.14/", "http://172.32.0.1/",
        "http://172.15.255.255/", "http://100.128.0.1/", "https://v6.test/", "http://[64:ff9b::5db8:d70e]/"})
    void allowsPublicAddresses(String url) {
        assertThat(guard.check(url)).isNotNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "not a url", "example.com", "ftp://public.test/", "file:///etc/passwd",
        "javascript:alert(1)", "mailto:a@public.test", "https://public.test:8080/", "https://public.test:22/",
        "https://user:pass@public.test/", "https://no-such-host.test/", "http://a_b/"})
    void refusesWhatIsNotAnHttpUrlOnAStandardPort(String url) {
        assertThatThrownBy(() -> guard.check(url))
                .isInstanceOfSatisfying(UrlGuard.Rejected.class,
                        r -> assertThat(r.reason()).isEqualTo(UrlGuard.Reason.INVALID_URL));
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
    }

    @Test
    void theRefusalSaysWhatTheAddressIs() {
        assertThatThrownBy(() -> guard.check("https://metadata.test/"))
                .hasMessage("metadata.test points to a link-local address (this includes cloud metadata services),"
                        + " which Probe doesn't scan.");
    }
}
