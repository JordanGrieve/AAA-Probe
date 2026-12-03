package dev.probe.browser;

import java.net.URI;
import java.net.URISyntaxException;

/**
 * A URL cut down to what a log line may carry: its scheme, host and port, never its path, query,
 * fragment or user name. A scanned URL's path and query can hold a token, a session id or an
 * email address (a password-reset link, a "magic" sign-in link), and logs are kept longer and
 * read more widely than the audit itself (ENGINEERING.md §8). The site is enough to follow an
 * audit through the logs; its id finds the rest in the database.
 *
 * <p>It lives in {@code browser} because the page loader logs with it and {@code browser} may
 * import nothing else from Probe; the worker may import {@code browser}, so both use this one.
 */
public final class LoggedUrl {

    private static final String NOT_A_URL = "(not a URL)";

    private LoggedUrl() {
    }

    /** "https://example.com" from "https://example.com/reset?token=…"; "data:" for a URL with no host. */
    public static String of(String url) {
        if (url == null) {
            return NOT_A_URL;
        }
        try {
            return of(new URI(url));
        } catch (URISyntaxException e) {
            // Not repeated, as it may be anything at all: a URL is logged to name a site, and
            // there is no site to name here.
            return NOT_A_URL;
        }
    }

    /** As {@link #of(String)}. */
    public static String of(URI url) {
        if (url.getScheme() == null) {
            return NOT_A_URL;
        }
        String authority = url.getRawAuthority();
        if (authority == null) {
            return url.getScheme() + ":";
        }
        // The host and port, without a "user:password@" in front. Taken from the authority, not
        // getHost(), because getHost() is null for a name Java won't parse as one (an underscore
        // in it), which browsers load all the same.
        return url.getScheme() + "://" + authority.substring(authority.lastIndexOf('@') + 1);
    }
}
