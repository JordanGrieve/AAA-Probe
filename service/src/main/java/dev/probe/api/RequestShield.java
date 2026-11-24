package dev.probe.api;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Runs before the controller on every request to the API:
 * <ul>
 *   <li>refuses a body bigger than {@code probe.api.max-body} bytes (413) before anything reads
 *       it. A scan needs a URL of at most 2048 characters and a token of at most 2048; a body much
 *       bigger is someone trying to make the API do work for nothing. A body sent without a
 *       length (chunked) is refused too (411): its size can't be known before it is read;</li>
 *   <li>adds headers that tell browsers to treat the answers as exactly what they say (no
 *       guessing a JSON answer is HTML) and to send no referrer from them.</li>
 * </ul>
 */
@Component
@Profile("api")
class RequestShield extends OncePerRequestFilter {

    private final long maxBody;

    RequestShield(@Value("${probe.api.max-body}") long maxBody) {
        this.maxBody = maxBody;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Referrer-Policy", "no-referrer");
        if (request.getMethod().equals("POST")) {
            long length = request.getContentLengthLong();
            if (length < 0 && "chunked".equalsIgnoreCase(request.getHeader("Transfer-Encoding"))) {
                refuse(response, HttpServletResponse.SC_LENGTH_REQUIRED, "Send the request with its length.");
                return;
            }
            if (length > maxBody) {
                refuse(response, HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE,
                        "That request is bigger than a scan needs.");
                return;
            }
        }
        chain.doFilter(request, response);
    }

    /** The contract's error body, written by hand: the controller and its advice never run. */
    private static void refuse(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"error\":\"invalid-url\",\"message\":\"" + message + "\"}");
    }
}
