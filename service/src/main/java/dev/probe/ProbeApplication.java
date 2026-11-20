package dev.probe;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Starts Spring.
 *
 * <p>{@code @SpringBootApplication} tells Spring to scan this package and every package
 * below it ({@code dev.probe.*}) for classes marked {@code @Component} and to create one
 * instance of each. Those instances are called beans; Spring hands them to each other
 * through their constructors. That is dependency injection.
 */
@SpringBootApplication
public class ProbeApplication {

    public static void main(String[] args) {
        // SpringApplication.exit asks every ExitCodeGenerator bean for its code,
        // so the CLI's exit code reaches the shell (and CI).
        System.exit(SpringApplication.exit(SpringApplication.run(ProbeApplication.class, args)));
    }
}
