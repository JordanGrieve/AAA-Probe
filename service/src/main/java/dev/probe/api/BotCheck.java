package dev.probe.api;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Checks that a person, not a script, started a scan, with Cloudflare Turnstile. The viewer's
 * scan form runs Turnstile's widget, which hands the browser a token; the API sends the token
 * and its secret key to Cloudflare's siteverify endpoint, which says whether the token is real,
 * unused and less than five minutes old. Each token works once.
 *
 * <p>On when {@code probe.api.turnstile.secret} is set (PROBE_TURNSTILE_SECRET, from Secret
 * Manager in production), off when it's empty, which is only allowed outside production: with
 * {@code probe.api.turnstile.required} (profile prod) the API refuses to start without it. The
 * site key in the viewer is public by design; this secret key never leaves the API.
 *
 * <p>A token must also be one the scan form asked for: Cloudflare says which action the widget
 * named ({@link #ACTION}, as in the viewer's useBotCheck) and which site it ran on, which must be
 * one of the viewer's: the hosts of {@code probe.api.allowed-origins}. So a real token from
 * another of the account's widgets, or from a copy of the page on another site, starts nothing.
 * Cloudflare also hears the visitor's address ({@link ClientAddress#visitor}).
 *
 * <p>Fails closed: if Cloudflare can't be reached or answers anything but success, the scan is
 * refused, since a check that lets everything through when it breaks isn't a check.
 */
@Component
@Profile("api")
class BotCheck {

    /** Turnstile's tokens are at most 2048 characters; anything longer isn't one. */
    static final int MAX_TOKEN_LENGTH = 2048;

    /** The action the viewer's widget names (web/src/components/useBotCheck.tsx). */
    static final String ACTION = "scan";

    private static final Duration TIMEOUT = Duration.ofSeconds(5);
    private static final Logger log = LoggerFactory.getLogger(BotCheck.class);

    static final String FAILED = "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.";
    static final String UNAVAILABLE = "WCAG Checker couldn't check that a person started this scan just now. Try again in a minute.";

    private final String secret;
    private final URI verifyUrl;
    private final Set<String> hostnames;
    private final JsonMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(TIMEOUT).build();

    /**
     * @param required {@code probe.api.turnstile.required}, true in production (profile prod):
     *     refuse to start without the secret, rather than run with the check off
     */
    BotCheck(@Value("${probe.api.turnstile.secret}") String secret,
            @Value("${probe.api.turnstile.verify-url}") URI verifyUrl,
            @Value("${probe.api.allowed-origins}") String[] allowedOrigins, JsonMapper json,
            @Value("${probe.api.turnstile.required}") boolean required) {
        this.secret = secret == null ? "" : secret.strip();
        if (required && this.secret.isEmpty()) {
            throw new IllegalStateException("PROBE_TURNSTILE_SECRET is empty, and in production the bot check must be on:"
                    + " give the API Turnstile's secret key (deploy/gcp/13-bot-check.sh). The API won't start without it.");
        }
        this.verifyUrl = verifyUrl;
        this.hostnames = hostnames(allowedOrigins);
        this.json = json;
    }

    boolean on() {
        return !secret.isEmpty();
    }

    /** The sites the viewer runs on: each allowed origin's host ("https://a.example" gives "a.example"). */
    static Set<String> hostnames(String[] origins) {
        Set<String> hosts = new HashSet<>();
        for (String origin : origins) {
            String host = URI.create(origin.strip()).getHost();
            if (host != null) {
                hosts.add(host.toLowerCase(Locale.ROOT));
            }
        }
        return Set.copyOf(hosts);
    }

    /**
     * Does nothing when the check is off or the token is good; otherwise throws
     * {@link ApiErrors.BotCheckFailed}. {@code visitor} is the visitor's address, or null.
     */
    void check(String token, String visitor) {
        if (!on()) {
            return;
        }
        if (token == null || token.isBlank() || token.length() > MAX_TOKEN_LENGTH) {
            throw new ApiErrors.BotCheckFailed(FAILED);
        }
        String form = "secret=" + URLEncoder.encode(secret, StandardCharsets.UTF_8)
                + "&response=" + URLEncoder.encode(token, StandardCharsets.UTF_8)
                + (visitor == null ? "" : "&remoteip=" + URLEncoder.encode(visitor, StandardCharsets.UTF_8));
        HttpRequest request = HttpRequest.newBuilder(verifyUrl)
                .timeout(TIMEOUT)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form))
                .build();
        JsonNode answer;
        try {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                log.warn("Turnstile's siteverify answered HTTP {}", response.statusCode());
                throw new ApiErrors.BotCheckFailed(UNAVAILABLE);
            }
            answer = json.readTree(response.body());
        } catch (IOException | RuntimeException e) {
            if (e instanceof ApiErrors.BotCheckFailed failed) {
                throw failed;
            }
            log.warn("Couldn't reach Turnstile's siteverify: {}", e.toString());
            throw new ApiErrors.BotCheckFailed(UNAVAILABLE);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiErrors.BotCheckFailed(UNAVAILABLE);
        }
        if (!answer.path("success").asBoolean(false)) {
            // The error codes say why (a reused token, an expired one, a bad secret); never the
            // token. A bad secret refuses every scan, so that one is a warning.
            String codes = answer.path("error-codes").toString();
            if (codes.contains("secret")) {
                log.warn("Turnstile refused Probe's secret key: {}", codes);
            } else {
                log.info("Turnstile refused a token: {}", codes);
            }
            throw new ApiErrors.BotCheckFailed(FAILED);
        }
        String action = answer.path("action").asString("");
        String hostname = answer.path("hostname").asString("").toLowerCase(Locale.ROOT);
        if (!ACTION.equals(action) || !hostnames.contains(hostname)) {
            log.info("Turnstile token from action \"{}\" on \"{}\", not Probe's scan form", action, hostname);
            throw new ApiErrors.BotCheckFailed(FAILED);
        }
    }
}
