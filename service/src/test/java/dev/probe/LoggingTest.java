package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/**
 * stdout carries the JSON report and nothing else, so log lines must go to stderr.
 *
 * <p>{@code @SpringBootTest} starts the application so that Spring's logging setup
 * (logback-spring.xml) is in force, as it is when the CLI runs. With no arguments the CLI just
 * prints its usage line, which is fine here.
 */
@SpringBootTest
@ExtendWith(OutputCaptureExtension.class)
class LoggingTest {

    /** SLF4J is the logging API Spring uses; Logback is the implementation behind it. */
    private static final Logger LOG = LoggerFactory.getLogger(LoggingTest.class);

    @Test
    void warningsGoToStderrNotStdout(CapturedOutput output) {
        LOG.warn("probe-logging-check");

        assertThat(output.getErr()).contains("probe-logging-check");
        assertThat(output.getOut()).doesNotContain("probe-logging-check");
    }
}
