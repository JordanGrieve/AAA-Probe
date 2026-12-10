package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import dev.probe.browser.PageLoader;
import dev.probe.browser.RequestGate;
import dev.probe.probes.ProbeWorld;
import dev.probe.worker.AuditWorker;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Every request a scanned page makes is checked, not just the URL that was submitted
 * (HANDOFF §9: "Never follow redirects into a private address"; FRONTEND-PLAN §5: "every browser
 * request, redirects included, is intercepted in the worker and checked the same way").
 *
 * <p>The pages come from {@link PageServer}, which the test guard lets through; the private
 * address is {@link PrivateServer}, which it does not. Each test asserts the private server saw
 * no request at all, so a request that was sent and then hidden from the page still fails.
 * The gate is the worker's own ({@link AuditWorker#gate}) around the test guard.
 */
@Timeout(value = 90, unit = TimeUnit.SECONDS)
class BrowserRequestsTest {

    private static final Duration LIMIT = Duration.ofSeconds(60);

    private final PrivateServer trap = new PrivateServer();
    /** The worker's gate around the test guard, recording what it refused. */
    private final RecordingGate gate = new RecordingGate(AuditWorker.gate(new PageServerGuard()));
    /**
     * Chromium's own Local Network Access checks are switched off, because they also stop some
     * of these requests (a page fulfilled by interception counts as public, and its WebSocket to
     * 127.0.0.1 is then refused by Chromium). These tests are about Probe's checks alone.
     */
    private final PageLoader loader = new PageLoader(PageLoader.Limits.DEFAULT, List.of(NO_LOCAL_NETWORK_CHECKS));

    static final String NO_LOCAL_NETWORK_CHECKS = "--disable-features=LocalNetworkAccessChecks";

    @AfterEach
    void stopTheTrap() {
        trap.close();
    }

    /**
     * Each way a page can make a request to a private address. The kinds are in escape.html.
     * A dedicated worker's fetch is included: Chromium routes it through the context too. A
     * dedicated worker's WebSocket is not; see the next test.
     */
    @ParameterizedTest
    @ValueSource(strings = {"image", "image-redirect", "iframe", "iframe-redirect", "script", "stylesheet", "fetch",
        "fetch-redirect", "xhr", "beacon", "event-source", "popup", "websocket", "worker-fetch", "service-worker"})
    void aPageCannotReachAPrivateAddress(String kind) {
        String result = loader.withPage(escape(kind), LIMIT, gate, stage -> { }, page -> String.valueOf(page.evaluate("window.done")));

        assertThat(trap.hits()).as("requests that reached the private address (%s: %s)", kind, result).isEmpty();
        assertThat(result).as("what the page saw").doesNotContain("secret");
    }

    /**
     * <b>Known gap.</b> A WebSocket opened inside a dedicated worker is seen neither by
     * {@code routeWebSocket} (which works inside pages only) nor by request routing. What stops
     * it is Chromium's own Local Network Access check: every page a hosted scan loads is handed
     * to Chromium by the interception, so Chromium counts it as public, and refuses its
     * connections to loopback and private addresses, checking the address it really connects to.
     * This test runs with that check on, as production does. The egress proxy (S3) closes the gap
     * for good.
     */
    @Test
    void aWorkersWebSocketIsLeftToChromiumsLocalNetworkCheck() {
        String result = new PageLoader().withPage(escape("worker-websocket"), LIMIT, gate, stage -> { },
                page -> String.valueOf(page.evaluate("window.done")));

        assertThat(trap.hits()).as("requests that reached the private address (%s)", result).isEmpty();
    }

    /** A redirect hop to a private address is refused, and the refusal names that address. */
    @Test
    void aRedirectOfASubresourceIsCheckedBeforeItIsFollowed() {
        loader.withPage(escape("fetch-redirect"), LIMIT, gate, stage -> { }, page -> page.evaluate("window.done"));

        assertThat(trap.hits()).isEmpty();
        assertThat(gate.refused()).anySatisfy(url -> assertThat(url).startsWith(trap.origin() + "/fetch-redirect"));
    }

    /**
     * The pages probe (probes/pages.js) fetches a site's sitemap from Probe's own world, not the
     * page's, and relies on those fetches being checked like the page's own: a same-site
     * address that redirects to a private one is refused at the hop.
     */
    @Test
    void aFetchFromProbesOwnWorldIsCheckedLikeThePagesOwn() {
        String sitemap = PageServer.url("/redirect?to=" + encode(trap.origin() + "/sitemap.xml"));
        String result = loader.withPage(URI.create(PageServer.url("/pages/titled.html")), LIMIT, gate, stage -> { },
                page -> {
                    try (ProbeWorld world = ProbeWorld.open(page)) {
                        return String.valueOf(world.evaluate(
                                "(url) => fetch(url).then((r) => r.text()).catch((e) => 'failed: ' + e)", sitemap));
                    }
                });

        assertThat(trap.hits()).isEmpty();
        assertThat(result).doesNotContain("secret");
        assertThat(gate.refused()).anySatisfy(url -> assertThat(url).startsWith(trap.origin() + "/sitemap.xml"));
    }

    /**
     * Service workers are blocked outright. Playwright 1.64 does route a service worker's own
     * requests in Chromium, but a worker that outlives the page and answers for it is more than a
     * scan needs, and older releases let its requests bypass the checks. Blocked, the worker
     * escape-sw.js never runs, so it never even asks for the private address: the gate is never
     * asked about it.
     */
    @Test
    void serviceWorkersNeverRun() {
        loader.withPage(escape("service-worker"), LIMIT, gate, stage -> { }, page -> page.evaluate("window.done"));

        assertThat(gate.refused()).noneMatch(url -> url.endsWith("/service-worker"));
        assertThat(trap.hits()).isEmpty();
    }

    /**
     * The page itself redirecting to a private address fails the whole load with the guard's
     * refusal: the worker fails the audit as blocked-address.
     */
    @Test
    void aPageThatRedirectsToAPrivateAddressIsRefused() {
        URI url = URI.create(PageServer.url("/redirect?to=" + encode(trap.origin() + "/admin")));

        assertThatThrownBy(() -> loader.withPage(url, LIMIT, gate, stage -> { }, Page::title))
                .isInstanceOfSatisfying(PageLoader.BlockedException.class, e -> {
                    assertThat(e.refusal().blockedAddress()).isTrue();
                    assertThat(e.getMessage()).isEqualTo("127.0.0.1 points to a loopback address, which WCAG Checker doesn't scan.");
                });
        assertThat(trap.hits()).isEmpty();
    }

    /** An allowed redirect is followed, and the page's URL is where it ended up. */
    @Test
    void anAllowedRedirectIsFollowedAndBecomesThePagesUrl() {
        URI url = URI.create(PageServer.url("/redirect?to=" + encode(PageServer.url("/pages/titled.html"))));

        String where = loader.withPage(url, LIMIT, gate, stage -> { }, page -> page.title() + " at " + page.url());

        assertThat(where).isEqualTo("Probe test page at " + PageServer.url("/pages/titled.html"));
    }

    /**
     * Why every request is fetched by the driver rather than let through: Chromium's request
     * interception does not see redirect hops. With plain {@code route.resume()} the hop to the
     * private address is made without the handler ever being asked. If a Playwright upgrade
     * changes this, this test fails and the workaround in RequestFilter can be reconsidered.
     */
    @Test
    void chromiumRoutingAloneDoesNotSeeRedirectHops() {
        List<String> routed = new CopyOnWriteArrayList<>();
        try (Playwright playwright = Playwright.create(); Browser browser = playwright.chromium().launch()) {
            BrowserContext context = browser.newContext();
            context.route(u -> true, route -> {
                routed.add(route.request().url());
                route.resume();
            });
            Page page = context.newPage();
            page.navigate(PageServer.url("/redirect?to=" + encode(trap.origin() + "/unseen")));
        }

        assertThat(routed).noneMatch(url -> url.startsWith(trap.origin()));
        assertThat(trap.hits()).containsExactly("GET /unseen");
    }

    /**
     * DNS rebinding: the name passed the check, but the connection went somewhere private. The
     * gate here allows every URL (as if DNS had answered with a public address) and checks only
     * the address the fetch connected to, as the real gate also does. The request still reaches
     * the private server (stopping that is the egress proxy's job, S3), but its answer never
     * reaches the page.
     */
    @Test
    void anAnswerFromAPrivateAddressNeverReachesThePage() {
        RequestGate rebound = new RequestGate() {
            @Override
            public Optional<Refusal> refuse(String url) {
                return Optional.empty();
            }

            @Override
            public Optional<Refusal> refuseConnection(String ipAddress, int port) {
                return gate.refuseConnection(ipAddress, port);
            }
        };

        String result = loader.withPage(escape("fetch"), LIMIT, rebound, stage -> { }, page -> String.valueOf(page.evaluate("window.done")));

        assertThat(trap.hits()).as("sent before the answer could be checked").containsExactly("GET /fetch");
        assertThat(result).startsWith("failed").doesNotContain("secret");
    }

    /**
     * WebRTC sends UDP (STUN) to whatever address a page names, and no request interception sees
     * it. Hosted scans start Chromium with a policy that sends no UDP without a proxy.
     */
    @Test
    void webRtcSendsNoUdpToAPrivateAddress() throws Exception {
        try (DatagramSocket stun = new DatagramSocket(0, InetAddress.getLoopbackAddress())) {
            stun.setSoTimeout(3000);
            String script = """
                    port => {
                      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:' + port }] });
                      pc.createDataChannel('x');
                      // Gathering runs after setLocalDescription; wait for it, or 3 seconds.
                      const gathered = new Promise(resolve => {
                        pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && resolve('complete');
                        setTimeout(() => resolve('waited'), 3000);
                      });
                      return pc.createOffer().then(offer => pc.setLocalDescription(offer)).then(() => gathered);
                    }""";

            loader.withPage(URI.create(PageServer.url("/pages/titled.html")), LIMIT, gate, stage -> { },
                    page -> page.evaluate(script, stun.getLocalPort()));

            DatagramPacket packet = new DatagramPacket(new byte[1500], 1500);
            assertThatThrownBy(() -> stun.receive(packet)).isInstanceOf(SocketTimeoutException.class);
        }
    }

    /**
     * Behind the egress proxy (S3), the driver's fetches go through it too, and a connection the
     * proxy refuses fails the page as a blocked address. Smokescreen refuses with its own answer:
     * 407 and an {@code X-Smokescreen-Error} header saying why. The stand-in proxy here refuses
     * everything, so if the fetch went around it the page would load from {@link PageServer}.
     */
    @Test
    void aPageTheEgressProxyRefusesFailsAsABlockedAddress() throws Exception {
        try (RefusingProxy proxy = new RefusingProxy()) {
            PageLoader proxied = new PageLoader(PageLoader.Limits.DEFAULT, List.of(),
                    PageLoader.Browsing.of("http://127.0.0.1:" + proxy.port(), false));

            assertThatThrownBy(() -> proxied.withPage(URI.create(PageServer.url("/pages/titled.html")), LIMIT, gate,
                    stage -> { }, page -> page.title()))
                    .isInstanceOfSatisfying(PageLoader.BlockedException.class, e -> {
                        assertThat(e.refusal().blockedAddress()).isTrue();
                        assertThat(e.getMessage()).contains("network proxy refused it: denied by the test proxy");
                    });
            assertThat(proxy.requests()).anySatisfy(line -> assertThat(line).contains("127.0.0.1:" + PageServer.port()));
        }
    }

    /**
     * A proxy that answers every request, CONNECT included, as Smokescreen answers one it refuses,
     * and remembers each request line. Raw sockets, because Java's own HTTP server cannot read a
     * CONNECT request.
     */
    private static final class RefusingProxy implements AutoCloseable {
        private final java.net.ServerSocket server;
        private final List<String> requests = new CopyOnWriteArrayList<>();

        RefusingProxy() throws java.io.IOException {
            server = new java.net.ServerSocket(0, 50, InetAddress.getLoopbackAddress());
            Thread.ofVirtual().start(() -> {
                while (!server.isClosed()) {
                    try (java.net.Socket socket = server.accept()) {
                        java.io.BufferedReader in = new java.io.BufferedReader(
                                new java.io.InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
                        requests.add(in.readLine());
                        socket.getOutputStream().write(("HTTP/1.1 407 Request Rejected by Proxy\r\n"
                                + "X-Smokescreen-Error: denied by the test proxy\r\n"
                                + "Content-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                    } catch (java.io.IOException e) {
                        // Closed by the test, or the client went away: either way, next.
                    }
                }
            });
        }

        int port() {
            return server.getLocalPort();
        }

        List<String> requests() {
            return List.copyOf(requests);
        }

        @Override
        public void close() throws java.io.IOException {
            server.close();
        }
    }

    private URI escape(String kind) {
        return URI.create(PageServer.url("/pages/escape.html?kind=" + kind + "&trap=" + encode(trap.origin())));
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    /** A gate that passes every question on and remembers the URLs it refused. */
    private static final class RecordingGate implements RequestGate {
        private final RequestGate inner;
        private final List<String> refused = new CopyOnWriteArrayList<>();

        RecordingGate(RequestGate inner) {
            this.inner = inner;
        }

        @Override
        public Optional<Refusal> refuse(String url) {
            Optional<Refusal> refusal = inner.refuse(url);
            refusal.ifPresent(r -> refused.add(url));
            return refusal;
        }

        @Override
        public Optional<Refusal> refuseConnection(String ipAddress, int port) {
            return inner.refuseConnection(ipAddress, port);
        }

        List<String> refused() {
            return List.copyOf(refused);
        }
    }
}
