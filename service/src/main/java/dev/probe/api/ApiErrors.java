package dev.probe.api;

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
 * {@code {"error": "<code>", "message": "<a sentence>"}}.
 *
 * <p>{@code @RestControllerAdvice} applies these {@code @ExceptionHandler} methods to every
 * controller: Spring calls the one whose exception type matches.
 */
@RestControllerAdvice
@Profile("api")
class ApiErrors {

    record ApiError(String error, String message) {}

    static final class NotFound extends RuntimeException {
        private static final long serialVersionUID = 1L;
    }

    static final class RateLimited extends RuntimeException {
        private static final long serialVersionUID = 1L;
        private final Duration retryAfter;

        /** @param why the first sentence of the answer; the wait is added after it */
        RateLimited(Duration retryAfter, String why) {
            super(why);
            this.retryAfter = retryAfter;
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
                .body(new ApiError("not-found", "There's no audit with that id."));
    }

    @ExceptionHandler
    ResponseEntity<ApiError> rateLimited(RateLimited e) {
        long seconds = Math.max(1, e.retryAfter.toSeconds());
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, Long.toString(seconds))
                .body(new ApiError("rate-limited", e.getMessage() + " Try again in " + seconds + " seconds."));
    }
}
