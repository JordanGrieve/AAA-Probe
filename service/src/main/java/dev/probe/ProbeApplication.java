package dev.probe;

import java.security.Security;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.Profiles;

/**
 * Starts Spring.
 *
 * <p>{@code @SpringBootApplication} tells Spring to scan this package and every package
 * below it ({@code dev.probe.*}) for classes marked {@code @Component} and to create one
 * instance of each. Those instances are called beans; Spring hands them to each other
 * through their constructors. That is dependency injection.
 *
 * <p>One jar, three ways to run it, chosen by Spring profile: none (the CLI), {@code api} (the
 * HTTP API), {@code worker} (drains the audit queue, then exits), and {@code local} (api and
 * worker in one process). See service/README.md.
 */
@SpringBootApplication
public class ProbeApplication {

    public static void main(String[] args) {
        // Every address check asks DNS afresh. Java keeps a name's answer for 30 seconds by
        // default, so the worker's second look after a failed load (AuditWorker.blockedNow, how
        // DNS rebinding shows itself) got its own first, public answer back whenever the load
        // failed within 30 seconds, and reported load-failed instead of blocked-address. It has
        // to be set before the first lookup. deploy/local/prove.sh check 5 is its test.
        Security.setProperty("networkaddress.cache.ttl", "0");
        Security.setProperty("networkaddress.cache.negative.ttl", "0");
        ConfigurableApplicationContext context = SpringApplication.run(ProbeApplication.class, args);
        if (context.getEnvironment().acceptsProfiles(Profiles.of("api"))) {
            // The API keeps serving: its web server's threads keep the JVM running until it is stopped.
            return;
        }
        // The CLI and the worker are done once run() returns. SpringApplication.exit asks every
        // ExitCodeGenerator bean for its code, so the CLI's exit code reaches the shell (and CI).
        System.exit(SpringApplication.exit(context));
    }
}
