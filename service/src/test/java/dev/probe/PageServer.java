package dev.probe;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;

/**
 * Serves the test classpath's fixture pages over HTTP, for the hosted scanner, which (unlike
 * the CLI) refuses file: URLs. The same pages the other tests open as files:
 * {@code url("/pages/titled.html")}. One server for the whole test run, on a free port of
 * 127.0.0.1. Uses the JDK's own small HTTP server, so no dependency is added.
 */
final class PageServer {

    private static final HttpServer SERVER = start();

    private PageServer() {}

    /** Where the page at this classpath path is served, for example {@code /pages/hang.html}. */
    static String url(String resource) {
        return origin() + resource;
    }

    /** {@code http://127.0.0.1:<port>}. */
    static String origin() {
        return "http://127.0.0.1:" + SERVER.getAddress().getPort();
    }

    private static HttpServer start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.createContext("/", exchange -> {
                String path = exchange.getRequestURI().getPath();
                try (exchange; InputStream page = PageServer.class.getResourceAsStream(path)) {
                    if (page == null || path.contains("..")) {
                        exchange.sendResponseHeaders(404, -1);
                        return;
                    }
                    byte[] body = page.readAllBytes();
                    exchange.getResponseHeaders().set("Content-Type", contentType(path));
                    exchange.sendResponseHeaders(200, body.length);
                    try (OutputStream out = exchange.getResponseBody()) {
                        out.write(body);
                    }
                }
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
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
