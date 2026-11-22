package dev.probe;

import dev.probe.guard.UrlGuard;
import java.net.URI;

/**
 * The test seam. The fixture pages are served from 127.0.0.1 on a random port, which the real
 * guard rightly refuses twice over. This guard lets exactly that server through (its URLs, and
 * connections to its port on 127.0.0.1) and hands everything else to the real rules, including
 * {@link PrivateServer}, which is also on 127.0.0.1 but on another port. So the refusal tests
 * still test the real thing.
 *
 * <p>Why production cannot switch it on: it is a subclass that exists only in the test sources,
 * which are never packaged into the jar, and nothing reads a setting to choose it. The production
 * {@link UrlGuard} has no allow-list and no switch; {@code AuditQueueTest} runs the worker profile
 * without this class and checks that a private address is still refused.
 */
final class PageServerGuard extends UrlGuard {

    @Override
    public URI check(String raw) {
        if (isPageServer(raw)) {
            return UrlGuard.normalise(URI.create(raw));
        }
        return super.check(raw);
    }

    @Override
    public URI normalForm(String raw) {
        if (isPageServer(raw)) {
            return UrlGuard.normalise(URI.create(raw));
        }
        return super.normalForm(raw);
    }

    @Override
    public void checkRequest(String raw) {
        if (!isPageServer(raw)) {
            super.checkRequest(raw);
        }
    }

    @Override
    public void checkConnection(String ipAddress, int port) {
        if (!(ipAddress.equals("127.0.0.1") && port == PageServer.port())) {
            super.checkConnection(ipAddress, port);
        }
    }

    private static boolean isPageServer(String raw) {
        return raw != null && raw.startsWith(PageServer.origin() + "/");
    }
}
