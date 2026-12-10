package dev.probe;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Serves the test classpath's fixture pages over HTTP, for the hosted scanner, which (unlike
 * the CLI) refuses file: URLs. The same pages the other tests open as files:
 * {@code url("/pages/titled.html")}. One server for the whole test run, on a free port of
 * 127.0.0.1. Uses the JDK's own small HTTP server, so no dependency is added.
 */
final class PageServer {

    /** Every n that /loop has served. Tests start from different numbers, so they can tell their hops apart. */
    private static final Set<Integer> LOOPS = ConcurrentHashMap.newKeySet();
    /** How many /hit requests were served, by their tag. */
    private static final Map<String, AtomicInteger> HITS = new ConcurrentHashMap<>();
    /** Addresses a test adds to the end of /sitemap.xml, such as a {@link PrivateServer}'s, which has a port of its own. */
    static final List<String> SITEMAP_EXTRA = new CopyOnWriteArrayList<>();
    private static final HttpServer SERVER = start();

    /** How many /hit?tag=<tag> requests reached the server. */
    static int hits(String tag) {
        AtomicInteger count = HITS.get(tag);
        return count == null ? 0 : count.get();
    }

    /** How many /loop requests were served with n from {@code from} up to {@code from + 999}. */
    static long loopRequests(int from) {
        return LOOPS.stream().filter(n -> n >= from && n < from + 1000).count();
    }

    private PageServer() {}

    /** Where the page at this classpath path is served, for example {@code /pages/hang.html}. */
    static String url(String resource) {
        return origin() + resource;
    }

    /** {@code http://127.0.0.1:<port>}. */
    static String origin() {
        return "http://127.0.0.1:" + port();
    }

    static int port() {
        return SERVER.getAddress().getPort();
    }

    private static HttpServer start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            // /redirect?to=<url> answers 302 to that URL: a public-looking page that sends the
            // browser somewhere else. The query arrives already decoded.
            server.createContext("/redirect", exchange -> {
                try (exchange) {
                    exchange.getResponseHeaders().set("Location", exchange.getRequestURI().getQuery().substring("to=".length()));
                    exchange.sendResponseHeaders(302, -1);
                }
            });
            // /loop?n=<n> redirects to /loop?n=<n+1>, for ever. Each n served is remembered.
            server.createContext("/loop", exchange -> {
                try (exchange) {
                    int n = Integer.parseInt(exchange.getRequestURI().getQuery().substring("n=".length()));
                    LOOPS.add(n);
                    exchange.getResponseHeaders().set("Location", "/loop?n=" + (n + 1));
                    exchange.sendResponseHeaders(302, -1);
                }
            });
            // /bytes?n=<n> answers n bytes of HTML, with their Content-Length.
            server.createContext("/bytes", exchange -> {
                byte[] body = ("<!doctype html><title>Big</title>"
                        + " ".repeat(Integer.parseInt(exchange.getRequestURI().getQuery().substring("n=".length()))))
                        .getBytes(StandardCharsets.UTF_8);
                send(exchange, 200, "text/html; charset=utf-8", body);
            });
            // /chunked?n=<n> answers the same as /bytes, but sent in chunks with no Content-Length.
            server.createContext("/chunked", exchange -> {
                byte[] body = ("<!doctype html><title>Big</title>"
                        + " ".repeat(Integer.parseInt(exchange.getRequestURI().getQuery().substring("n=".length()))))
                        .getBytes(StandardCharsets.UTF_8);
                try (exchange) {
                    exchange.getResponseHeaders().set("Content-Type", "text/html; charset=utf-8");
                    exchange.sendResponseHeaders(200, 0);
                    try (OutputStream out = exchange.getResponseBody()) {
                        out.write(body);
                    }
                }
            });
            // /hit?tag=<tag>&... answers a few bytes and counts the request under its tag.
            server.createContext("/hit", exchange -> {
                String query = exchange.getRequestURI().getQuery();
                String tag = query.substring("tag=".length()).split("&")[0];
                HITS.computeIfAbsent(tag, t -> new AtomicInteger()).incrementAndGet();
                send(exchange, 200, "text/plain", "hit".getBytes(StandardCharsets.UTF_8));
            });
            // /download answers with a file to save, not a page to show.
            server.createContext("/download", exchange -> {
                exchange.getResponseHeaders().set("Content-Disposition", "attachment; filename=\"report.bin\"");
                send(exchange, 200, "application/octet-stream", new byte[1024]);
            });
            // /never sends its headers and the start of a page, then nothing more until the
            // client gives up: a page that never finishes loading.
            server.createContext("/never", exchange -> {
                try (exchange) {
                    exchange.getResponseHeaders().set("Content-Type", "text/html; charset=utf-8");
                    exchange.sendResponseHeaders(200, 0);
                    OutputStream out = exchange.getResponseBody();
                    out.write("<!doctype html><title>Never</title><p>Loading".getBytes(StandardCharsets.UTF_8));
                    out.flush();
                    Thread.sleep(Duration.ofMinutes(5));
                } catch (InterruptedException | IOException e) {
                    // The client went away, or the test run is ending.
                }
            });
            // /sitemap.xml lists five pages of this server (titled.html, by query) and the cloud
            // metadata server's address, for a multi-page check (MultiPageCheckTest). Written
            // here, as the addresses carry the port.
            server.createContext("/sitemap.xml", exchange -> {
                StringBuilder xml = new StringBuilder(
                        "<?xml version=\"1.0\"?><urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">");
                List<String> locs = new ArrayList<>(List.of(origin() + "/pages/titled.html", "http://169.254.169.254/latest/meta-data/",
                        origin() + "/pages/titled.html?page=2", origin() + "/pages/titled.html?page=3",
                        origin() + "/pages/titled.html?page=4", origin() + "/pages/titled.html?page=5"));
                locs.addAll(SITEMAP_EXTRA);
                for (String loc : locs) {
                    xml.append("<url><loc>").append(loc).append("</loc></url>");
                }
                send(exchange, 200, "application/xml", xml.append("</urlset>").toString().getBytes(StandardCharsets.UTF_8));
            });
            server.createContext("/", exchange -> {
                String path = exchange.getRequestURI().getPath();
                try (exchange; InputStream page = PageServer.class.getResourceAsStream(path)) {
                    if (page == null || path.contains("..")) {
                        exchange.sendResponseHeaders(404, -1);
                        return;
                    }
                    send(exchange, 200, contentType(path), page.readAllBytes());
                }
            });
            // A thread per request (virtual threads are cheap), so /never cannot hold up the rest.
            server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
            server.start();
            return server;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static void send(HttpExchange exchange, int status, String contentType, byte[] body) throws IOException {
        try (exchange) {
            exchange.getResponseHeaders().set("Content-Type", contentType);
            exchange.sendResponseHeaders(status, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        }
    }

    private static String contentType(String path) {
        if (path.endsWith(".html")) {
            return "text/html; charset=utf-8";
        }
        if (path.endsWith(".js")) {
            return "text/javascript";
        }
        return "application/octet-stream";
    }
}
