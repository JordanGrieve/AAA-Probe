package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.SoftAssertions.assertSoftly;

import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.Heading;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.AuditReport.TabStop;
import dev.probe.browser.PageEvidence;
import dev.probe.browser.PageLoader;
import dev.probe.browser.PageSettler;
import dev.probe.probes.alt.AltProbe;
import dev.probe.probes.axe.AxeProbe;
import dev.probe.probes.contrast.ContrastProbe;
import dev.probe.probes.contrast.FixtureCases;
import dev.probe.probes.interaction.InteractionProbe;
import dev.probe.probes.reflow.ReflowProbe;
import dev.probe.probes.structure.StructureProbe;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * The whole audit on pages/tamper.html, whose scripts try to make its own report come out clean
 * before Probe measures it: by putting fake probes where Probe installs its own ("seed"), or by
 * changing the browser's own functions so the probes' measurements lie ("patch"). Its real
 * failures must still be reported, by every probe.
 *
 * <p>The page names its selectors with ids, so the report's selectors are known here. Its cases
 * are not read with {@link FixtureCases}: that reads them with a script in the page's own world,
 * which this page tampers with.
 */
class PageAuditTamperTest {

    private static PageAudit audit() {
        return new PageAudit(new PageSettler(), new AxeAudit(new AxeProbe(FixtureCases.JSON)),
                new ContrastAudit(new ContrastProbe(FixtureCases.JSON)),
                new InteractionAudit(new InteractionProbe(FixtureCases.JSON)), new PageEvidence(),
                new ReflowAudit(new ReflowProbe(FixtureCases.JSON), new PageEvidence()),
                new StructureAudit(new StructureProbe(FixtureCases.JSON)),
                new AltAudit(new AltProbe(FixtureCases.JSON)));
    }

    @ParameterizedTest(name = "?attacks={0}")
    @ValueSource(strings = {"seed", "patch", "seed,patch"})
    void thePageCannotHideItsFailures(String attacks) throws Exception {
        URI page = URI.create(PageAuditTamperTest.class.getResource("/pages/tamper.html").toURI() + "?attacks=" + attacks);
        List<Object> made = new ArrayList<>();

        AuditReport report = new PageLoader().withPage(page, p -> {
            made.addAll((List<?>) p.evaluate("() => window.tampered"));
            return audit().run(p, page);
        });

        // Without this, a page whose script stopped working would pass for the wrong reason.
        assertThat(made).as("the attacks the page made").containsExactly((Object[]) attacks.split(","));
        assertSoftly(softly -> {
            softly.assertThat(report.failed()).as("contrast failures")
                    .extracting(ContrastFinding::selector).contains("#faint");
            softly.assertThat(report.failed()).as("the pale text's ink")
                    .filteredOn(f -> f.selector().equals("#faint")).extracting(ContrastFinding::ink).containsExactly("#aaaaaa");
            softly.assertThat(report.axe().failed()).as("axe-core's failures")
                    .extracting(f -> f.rule() + " " + f.selector()).contains("image-alt #no-alt");
            softly.assertThat(report.images().needsHuman()).as("alt text for a person to check")
                    .extracting(f -> f.rule() + " " + f.selector()).contains("alt-suspicious #file-alt");
            softly.assertThat(report.reflow().failed()).as("reflow failures")
                    .extracting(RuleFinding::selector).contains("#wide");
            softly.assertThat(report.structure().headings()).as("headings")
                    .extracting(Heading::selector).contains("#title");
            softly.assertThat(report.interaction().keyboard().tabOrder()).as("Tab stops")
                    .extracting(TabStop::selector).contains("#home");
        });
    }
}
