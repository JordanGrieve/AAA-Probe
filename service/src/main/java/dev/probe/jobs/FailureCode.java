package dev.probe.jobs;

/** Why an audit failed: the {@code failure.code} values of the API contract. */
public enum FailureCode {
    /** The URL now resolves to an address a scan must never reach (checked again by the worker). */
    BLOCKED_ADDRESS("blocked-address"),
    /** The page could not be loaded: DNS, refused connection, TLS error and so on. */
    LOAD_FAILED("load-failed"),
    /**
     * The site answered with its bot check (such as Cloudflare's "Just a moment...") instead of
     * its page, and the check didn't let the browser through: browser.BotCheckPage.
     */
    SITE_BLOCKED("site-blocked"),
    /** The audit ran past probe.timeout and its browser was killed. */
    TIMEOUT("timeout"),
    /** Anything else, after the retries ran out. */
    INTERNAL("internal");

    private final String code;

    FailureCode(String code) {
        this.code = code;
    }

    public String code() {
        return code;
    }
}
