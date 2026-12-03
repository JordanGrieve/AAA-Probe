package dev.probe.browser;

import com.microsoft.playwright.APIResponse;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.Frame;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.PlaywrightException;
import com.microsoft.playwright.Request;
import com.microsoft.playwright.Route;
import com.microsoft.playwright.WebSocketRoute;
import com.microsoft.playwright.options.ServerAddr;
import java.net.URI;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Checks every request a scanned page makes, for the hosted worker. Installed on the browser
 * context, so it sees the page, its frames, popups and dedicated workers alike.
 *
 * <p><b>Why the browser never fetches anything itself.</b> Chromium's request interception sees
 * the first request of a redirect chain but not the hops after it: a public page that answers
 * "302, go to http://169.254.169.254/" would be followed without asking (tested in
 * {@code BrowserRequestsTest}). So each request is fetched here, by the Playwright driver, with
 * redirects switched off; every redirect is checked before it is followed, and the browser is
 * handed the final answer. A redirect of the page itself is not followed here: the request is
 * stopped and {@link PageLoader} navigates to the new address, so the page's own URL stays right.
 * Redirects of everything else are followed here, so a redirected stylesheet or frame sees its
 * first URL as its own (relative links inside it resolve against that).
 *
 * <p>After each fetch the address the driver actually connected to is checked too, so a name
 * that resolved to a public address for the check and a private one for the connection (DNS
 * rebinding) cannot get its answer into the page. The request has still been sent by then; the
 * egress proxy (S3) is what stops it being sent.
 *
 * <p>All of this runs on the Playwright thread, inside whatever call the page is busy with, so
 * the fields need no locking.
 */
final class RequestFilter {

    private static final Set<Integer> REDIRECTS = Set.of(301, 302, 303, 307, 308);
    /** Request headers that belong to one site and must not follow a redirect to another. */
    private static final Set<String> CREDENTIALS = Set.of("cookie", "authorization");

    /** What happened to the latest request for the page itself, if it did not simply load. */
    sealed interface Outcome {}

    /** The page redirected; {@link PageLoader} navigates to {@code location} next. */
    record Redirected(String location) implements Outcome {}

    /** The gate refused the page (or the address its fetch connected to). */
    record Refused(RequestGate.Refusal refusal) implements Outcome {}

    /** The fetch failed or broke a limit; {@code message} says how. */
    record Failed(String message) implements Outcome {}

    private final RequestGate gate;
    private final PageLoader.Limits limits;
    /** The egress proxy the driver's fetches go through, or null for none. */
    private final URI proxy;
    private Page page;
    private Outcome outcome;
    private long bytes;
    /** Requests that went out (passed the gate), in all and by host. */
    private int requests;
    private final Map<String, Integer> requestsByHost = new HashMap<>();
    private final List<String> refused = new ArrayList<>();

    RequestFilter(RequestGate gate, PageLoader.Limits limits) {
        this(gate, limits, null);
    }

    RequestFilter(RequestGate gate, PageLoader.Limits limits, URI proxy) {
        this.gate = gate;
        this.limits = limits;
        this.proxy = proxy;
    }

    /**
     * The header Smokescreen (the egress proxy) puts on its own answer when it refuses a
     * connection, with the reason. It answers 407 for a refused plain-HTTP request; a refused
     * HTTPS connection fails the fetch instead.
     */
    static final String PROXY_REFUSAL_HEADER = "x-smokescreen-error";

    /** Starts checking every request and WebSocket made in this context. */
    void install(BrowserContext context, Page mainPage) {
        this.page = mainPage;
        context.route(url -> true, this::handle);
        context.routeWebSocket(url -> true, this::handleWebSocket);
    }

    /** Forgets the outcome of the previous navigation of the page. */
    void startNavigation() {
        outcome = null;
    }

    /** What happened to the page's latest navigation, or null if nothing out of the ordinary. */
    Outcome outcome() {
        return outcome;
    }

    /** The URLs of the requests refused so far. */
    List<String> refused() {
        return List.copyOf(refused);
    }

    private void handle(Route route) {
        Request request = route.request();
        String url = request.url();
        boolean isPage = isPageDocument(request);
        Optional<RequestGate.Refusal> refusal = gate.refuse(url);
        if (refusal.isPresent()) {
            refuse(route, url, isPage, refusal.get());
            return;
        }
        String scheme = url.substring(0, Math.max(0, url.indexOf(':'))).toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            // data: and blob: (the gate allowed them) are answered inside the browser.
            route.resume();
            return;
        }
        Optional<String> overLimit = countRequest(url);
        if (overLimit.isPresent()) {
            fail(route, isPage, overLimit.get());
            return;
        }
        try {
            fetchAndFulfil(route, request, url, isPage);
        } catch (PlaywrightException | IllegalArgumentException e) {
            // The fetch failed (no such host, refused connection, TLS error) or a Location
            // header could not be read. The browser sees a failed request, as it would have.
            fail(route, isPage, PageLoader.cause(e.getMessage()));
        }
    }

    private void fetchAndFulfil(Route route, Request request, String url, boolean isPage) {
        APIResponse response = route.fetch(new Route.FetchOptions().setMaxRedirects(0));
        String at = url;
        for (int hops = 0; REDIRECTS.contains(response.status()) && response.headers().containsKey("location"); hops++) {
            String next = URI.create(at).resolve(response.headers().get("location").strip()).toString();
            response.dispose();
            if (isPage) {
                // An empty page rather than an abort: an aborted navigation leaves Chromium
                // showing its own error page, which would interrupt the next navigation.
                outcome = new Redirected(next);
                route.fulfill(new Route.FulfillOptions().setStatus(200).setContentType("text/html").setBody(""));
                return;
            }
            if (hops >= limits.maxRedirects()) {
                fail(route, false, "more than " + limits.maxRedirects() + " redirects");
                return;
            }
            Optional<RequestGate.Refusal> refusal = gate.refuse(next);
            if (refusal.isPresent()) {
                refuse(route, next, false, refusal.get());
                return;
            }
            Optional<String> overLimit = countRequest(next);
            if (overLimit.isPresent()) {
                fail(route, false, overLimit.get());
                return;
            }
            Route.FetchOptions options = new Route.FetchOptions().setUrl(next).setMaxRedirects(0);
            if (!origin(next).equals(origin(at))) {
                options.setHeaders(withoutCredentials(request.headers()));
            }
            if (response.status() == 303) {
                options.setMethod("GET");
            }
            response = route.fetch(options);
            at = next;
        }
        // A redirect loop above ends at the first answer that is not a redirect, so a refusal by
        // the proxy at any hop arrives here.
        // (A lambda may only use a variable that is never reassigned, hence the copy.)
        APIResponse answer = response;
        Optional<RequestGate.Refusal> connected = proxyRefusal(answer).or(() -> connectedAddress(answer));
        if (connected.isPresent()) {
            response.dispose();
            refuse(route, at, isPage, connected.get());
            return;
        }
        long size = contentLength(response);
        if (size < 0) {
            // No Content-Length (sent in chunks): the driver has the whole answer by now, so it
            // is measured, decompressed, and held to the same limits before the page may have it.
            size = response.body().length;
        }
        if (size > limits.maxResponseBytes() || bytes + size > limits.maxTotalBytes()) {
            response.dispose();
            fail(route, isPage, size > limits.maxResponseBytes()
                    ? "larger than " + size(limits.maxResponseBytes())
                    : "the page's files add up to more than " + size(limits.maxTotalBytes()));
            return;
        }
        bytes += Math.max(0, size);
        route.fulfill(new Route.FulfillOptions().setResponse(response));
    }

    /**
     * Counts a request about to go out, and says why not if it would be one too many: in all
     * ({@link PageLoader.Limits#maxRequests()}) or to its host
     * ({@link PageLoader.Limits#maxRequestsPerHost()}). A refused one isn't counted.
     */
    private Optional<String> countRequest(String url) {
        if (requests >= limits.maxRequests()) {
            return Optional.of("more than " + limits.maxRequests() + " requests in one scan");
        }
        String host = Optional.ofNullable(URI.create(url).getHost()).orElse("").toLowerCase(Locale.ROOT);
        int toHost = requestsByHost.getOrDefault(host, 0);
        if (toHost >= limits.maxRequestsPerHost()) {
            return Optional.of("more than " + limits.maxRequestsPerHost() + " requests to " + host + " in one scan");
        }
        requests++;
        requestsByHost.put(host, toHost + 1);
        return Optional.empty();
    }

    /** The proxy's own answer saying it refused the connection, if this is one. */
    private Optional<RequestGate.Refusal> proxyRefusal(APIResponse response) {
        String reason = proxy == null ? null : response.headers().get(PROXY_REFUSAL_HEADER);
        if (reason == null) {
            return Optional.empty();
        }
        return Optional.of(new RequestGate.Refusal(true, "The scanner's network proxy refused it: " + reason.strip()));
    }

    /**
     * Checks the address the driver really connected to, when Playwright reports it. Through the
     * proxy, that is the proxy itself (on loopback, which the gate would refuse); the proxy
     * checked the site's address when it connected, at the moment it connected, which is the
     * check that closes DNS rebinding. Any other address is still checked.
     */
    private Optional<RequestGate.Refusal> connectedAddress(APIResponse response) {
        ServerAddr address = response.serverAddr();
        if (address == null || address.ipAddress == null) {
            return Optional.empty();
        }
        if (proxy != null && address.ipAddress.equals(proxy.getHost()) && address.port == proxy.getPort()) {
            return Optional.empty();
        }
        return gate.refuseConnection(address.ipAddress, address.port);
    }

    private void handleWebSocket(WebSocketRoute socket) {
        Optional<RequestGate.Refusal> refusal = gate.refuse(socket.url());
        if (refusal.isPresent()) {
            refused.add(socket.url());
            socket.close();
            return;
        }
        Optional<String> overLimit = countRequest(socket.url());
        if (overLimit.isPresent()) {
            refused.add(socket.url());
            socket.close();
            return;
        }
        // Connects the page's WebSocket to the real server and passes messages both ways.
        socket.connectToServer();
    }

    /**
     * Whether this is a request for the scanned page's own document, rather than a frame,
     * popup, worker or subresource. Service-worker requests have no frame and throw.
     */
    private boolean isPageDocument(Request request) {
        if (!request.isNavigationRequest()) {
            return false;
        }
        try {
            Frame frame = request.frame();
            return frame.parentFrame() == null && frame.page() == page;
        } catch (PlaywrightException e) {
            // No frame (a service worker's request): not the page's document, so it is checked
            // and counted like any other request; nothing is let through for it.
            return false;
        }
    }

    private void refuse(Route route, String url, boolean isPage, RequestGate.Refusal refusal) {
        refused.add(url);
        if (isPage) {
            outcome = new Refused(refusal);
        }
        abort(route);
    }

    private void fail(Route route, boolean isPage, String message) {
        if (isPage) {
            outcome = new Failed(message);
        } else {
            refused.add(route.request().url());
        }
        abort(route);
    }

    private static void abort(Route route) {
        try {
            route.abort("blockedbyclient");
        } catch (PlaywrightException e) {
            // The page or frame went away while the request was being checked; nothing to stop.
        }
    }

    private static Map<String, String> withoutCredentials(Map<String, String> headers) {
        Map<String, String> kept = new HashMap<>(headers);
        kept.keySet().removeIf(name -> CREDENTIALS.contains(name.toLowerCase(Locale.ROOT)));
        return kept;
    }

    private static String origin(String url) {
        URI uri = URI.create(url);
        return uri.getScheme() + "://" + uri.getRawAuthority();
    }

    /** The declared size, or -1 when the server did not say (a streamed answer). */
    private static long contentLength(APIResponse response) {
        String length = response.headers().get("content-length");
        try {
            return length == null ? -1 : Long.parseLong(length.strip());
        } catch (NumberFormatException e) {
            // A size that isn't a number is no size at all: the caller then measures the body
            // itself, so the limits still hold.
            return -1;
        }
    }

    /** A size for a person to read: "25 MB", "12 KB" or "900 bytes". */
    static String size(long bytes) {
        if (bytes >= 1024 * 1024) {
            return bytes / (1024 * 1024) + " MB";
        }
        return bytes >= 1024 ? bytes / 1024 + " KB" : bytes + " bytes";
    }
}
