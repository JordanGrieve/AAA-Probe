package dev.probe.probes.contrast;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import java.net.URI;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/**
 * The brief: "A self test injects a deliberately broken element per probe and asserts each one
 * still fires." The page lives in probes/selftest/ and is loaded from the jar's classpath, the
 * same copy the CLI and service will use.
 */
class ContrastSelfTestTest {

    private static ContrastReport report;
    private static Resolution resolution;

    @BeforeAll
    static void scanSelfTest() throws Exception {
        URI page = ContrastSelfTestTest.class.getResource("/probes/selftest/contrast.html").toURI();
        ContrastProbe probe = new ContrastProbe(FixtureCases.JSON);

        new PageLoader().withPage(page, p -> {
            report = probe.measure(p);
            resolution = FixtureCases.resolve(p, ContrastProbeGroundTest.selectors(report));
            return null;
        });
    }

    @Test
    void selfTestPageStillContainsABrokenElement() {
        assertThat(resolution.cases())
                .as("cases that declare an AA failure")
                .filteredOn(c -> "not-met".equals(c.expect().get("aa")))
                .isNotEmpty();
    }

    @TestFactory
    Stream<DynamicTest> everyBrokenElementStillFires() {
        return resolution.perCase((expected, selector) -> ContrastCaseChecks.check(report, expected, selector));
    }
}
