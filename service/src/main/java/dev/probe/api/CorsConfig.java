package dev.probe.api;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * CORS: which web pages may call the API from a browser. Only the viewer's own origins
 * (property probe.api.allowed-origins); a browser on any other site gets no
 * Access-Control-Allow-Origin header, so it cannot read the answer, and its preflight is
 * refused with 403.
 *
 * <p>CORS only binds browsers. It is not access control: curl ignores it. Abuse is limited by
 * the rate limit and the concurrency cap (S2). {@code @Configuration} marks a class that sets
 * Spring up; {@link WebMvcConfigurer} is Spring MVC's hook for that.
 */
@Configuration
@Profile("api")
class CorsConfig implements WebMvcConfigurer {

    private final String[] allowedOrigins;

    /** Spring splits a comma-separated property into the array. */
    CorsConfig(@Value("${probe.api.allowed-origins}") String[] allowedOrigins) {
        this.allowedOrigins = allowedOrigins;
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/v1/**")
                .allowedOrigins(allowedOrigins)
                .allowedMethods("GET", "POST")
                .allowedHeaders(HttpHeaders.CONTENT_TYPE)
                .exposedHeaders(HttpHeaders.RETRY_AFTER)
                .allowCredentials(false)
                .maxAge(3600);
    }
}
