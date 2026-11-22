package dev.probe.jobs;

/** Why an audit failed: the {@code failure.code} values of the API contract. */
public enum FailureCode {
    /** The URL now resolves to an address a scan must never reach (checked again by the worker). */
    BLOCKED_ADDRESS("blocked-address"),
    /** The page could not be loaded: DNS, refused connection, TLS error and so on. */
    LOAD_FAILED("load-failed"),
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
