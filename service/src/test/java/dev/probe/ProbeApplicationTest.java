package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.cli.ProbeCli;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/**
 * Starts the whole Spring application, as {@code java -jar} would, and checks the wiring.
 *
 * <p>{@code @SpringBootTest} boots the real application context for the test.
 * {@code @Autowired} asks Spring to hand the test the bean it created.
 */
@SpringBootTest(args = "https://example.com")
class ProbeApplicationTest {

    @Autowired
    private ProbeCli cli;

    @Test
    void contextStartsAndCliRunsWithItsArguments() {
        assertThat(cli.getExitCode()).isZero();
    }
}
