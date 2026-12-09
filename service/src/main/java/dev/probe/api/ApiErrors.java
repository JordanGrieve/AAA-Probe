package dev.probe.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import dev.probe.guard.UrlGuard;
import java.time.Duration;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * Turns exceptions thrown by the controller into the contract's error bodies,
 * {@code {"error": "<code>", "message": "<a sentence>"}}, and for a 429 which limit it was
 * ({@code "limit"}).
 *
 * <p>{@code @RestControllerAdvice} applies these {@code @ExceptionHandler} methods to every
 * controller: Spring calls the one whose exception type matches.
 */
@RestControllerAdvice
@Profile("api")
class ApiErrors {

    /** {@code limit} is only on a 429; NON_NULL leaves it out of every other answer. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record ApiError(String error, String message, String limit) {

        ApiError(String error, String message) {
            this(error, message, null);
        }
    }

    static final class NotFound extends RuntimeException {
        private static final long serialVersionUID = 1L;

        NotFound() {
            this("audit");
        }

        /** @param what what has no such id: "audit" or "check" */
        NotFound(String what) {
            super(what);
        }
    }

    /** {@code pages} in a POST was not a whole number from 1 to the most allowed. */
    static final class InvalidPages extends RuntimeException {
        private static final long serialVersionUID = 1L;

        InvalidPages(int max) {
            super("Ask for 1 to " + max + " pages.");
        }
    }

    static final class RateLimited extends RuntimeException {
        private static final long serialVersionUID = 1L;
        private final transient RateLimiter.Refusal refusal;

        /** @param why the first sentence of the answer; the wait is added after it */
        RateLimited(RateLimiter.Refusal refusal, String why) {
            super(why);
            this.refusal = refusal;
        }
    }

    /** The bot check (BotCheck) didn't confirm a person started the scan. */
    static final class BotCheckFailed extends RuntimeException {
        private static final long serialVersionUID = 1L;

        BotCheckFailed(String message) {
            super(message);
        }
    }

    @ExceptionHandler
    ResponseEntity<ApiError> rejected(UrlGuard.Rejected e) {
        return ResponseEntity.badRequest().body(new ApiError(e.reason().code(), e.getMessage()));
    }

    /** No body, a body that is not JSON, or not sent as JSON: as unusable as a bad URL. */
    @ExceptionHandler({HttpMessageNotReadableException.class, HttpMediaTypeNotSupportedException.class})
    ResponseEntity<ApiError> unreadable(Exception e) {
        return ResponseEntity.badRequest().body(new ApiError(UrlGuard.Reason.INVALID_URL.code(),
                "Send the address as JSON, like {\"url\": \"https://example.com/\"}."));
    }

    @ExceptionHandler
    ResponseEntity<ApiError> notFound(NotFound e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(new ApiError("not-found", "There's no " + e.getMessage() + " with that id."));
    }

    @ExceptionHandler
    ResponseEntity<ApiError> invalidPages(InvalidPages e) {
        return ResponseEntity.badRequest().body(new ApiError("invalid-pages", e.getMessage()));
    }

    @ExceptionHandler
    ResponseEntity<ApiError> rateLimited(RateLimited e) {
        long seconds = Math.max(1, e.refusal.retryAfter().toSeconds());
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, Long.toString(seconds))
                .body(new ApiError("rate-limited", e.getMessage() + " Try again in " + waitWords(seconds) + ".",
                        e.refusal.limit().code));
    }

    @ExceptionHandler
    ResponseEntity<ApiError> botCheckFailed(BotCheckFailed e) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ApiError("bot-check-failed", e.getMessage()));
    }

    /** A wait in words: seconds up to 90 seconds, minutes up to 90 minutes, then hours. */
    static String waitWords(long seconds) {
        if (seconds <= 90) {
            return seconds + (seconds == 1 ? " second" : " seconds");
        }
        if (seconds <= 90 * 60) {
            return ceilDiv(seconds, 60) + " minutes";
        }
        return ceilDiv(seconds, 3600) + " hours";
    }

    private static long ceilDiv(long a, long b) {
        return (a + b - 1) / b;
    }
}
