package dev.probe.summary;

import static dev.probe.summary.Reports.grey5a;
import static dev.probe.summary.Reports.grey777;
import static dev.probe.summary.Reports.overGradient;
import static dev.probe.summary.Reports.report;
import static dev.probe.summary.Reports.rule;
import static dev.probe.summary.Reports.scanned;
import static dev.probe.summary.Reports.withAxe;
import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport;
import dev.probe.audit.AuditReport.RuleFinding;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Which decisions apply to which findings, and what that does to the counts that decide the job. */
class PageDecisionsTest {

    private static final String PAGE = "http://localhost:8000/";
    private static final String OTHER_PAGE = "http://localhost:8000/other";

    private static final RuleFinding IMAGE_ALT = rule("image-alt", "1.1.1", "A", "img.logo", null, List.of("No alt"));
    private static final RuleFinding SAME_LINKS =
            rule("identical-links-same-purpose", "2.4.9", "AAA", "a.more", null, List.of("Check the links"));

    private static AuditReport page() {
        return withAxe(report(PAGE, List.of(grey777(), grey5a()), List.of(overGradient()), List.of()),
                List.of(IMAGE_ALT), List.of(SAME_LINKS));
    }

    static Decision on(String page, String key, String fingerprint, Decision.Kind kind) {
        return new Decision(page, key, fingerprint, kind, "Checked by hand.", "Sam", "2026-11-21");
    }

    static Decision dismissGrey777(String page) {
        return on(page, FindingKey.key(grey777()), FindingKey.fingerprint(grey777()), Decision.Kind.FALSE_POSITIVE);
    }

    @Test
    void aDismissalWithTheSameFingerprintStopsTheFailureCounting() {
        List<Decision> decisions = List.of(dismissGrey777(PAGE));

        PageDecisions applied = PageDecisions.of(page(), decisions);
        Totals totals = Totals.of(List.of(scanned(page())), FailOn.AAA, decisions);

        assertThat(applied.dismissed()).extracting(e -> e.decision().key()).containsExactly("text-contrast|main > p");
        assertThat(totals.failed()).as("still found").isEqualTo(3);
        assertThat(totals.failing()).isEqualTo(2);
        assertThat(totals.dismissed()).isEqualTo(1);
    }

    @Test
    void anAxeFailureCanBeDismissedToo() {
        List<Decision> decisions = List.of(on(PAGE, "image-alt|img.logo", "<x>", Decision.Kind.NOT_APPLICABLE));

        Totals totals = Totals.of(List.of(scanned(page())), FailOn.AAA, decisions);

        assertThat(totals.failing()).isEqualTo(2);
        assertThat(totals.dismissed()).isEqualTo(1);
    }

    /** The element changed after the decision: the decision is not applied, and the failure counts. */
    @Test
    void aStaleFingerprintIsNotApplied() {
        List<Decision> decisions = List.of(on(PAGE, FindingKey.key(grey777()), "Grey 777|#888888|#ffffff",
                Decision.Kind.FALSE_POSITIVE));

        PageDecisions applied = PageDecisions.of(page(), decisions);
        Totals totals = Totals.of(List.of(scanned(page())), FailOn.AAA, decisions);

        assertThat(applied.dismissed()).isEmpty();
        assertThat(applied.stale()).extracting(PageDecisions.Entry::fingerprintNow)
                .containsExactly("Grey 777|#777777|#ffffff");
        assertThat(totals.failing()).isEqualTo(3);
        assertThat(totals.dismissed()).isZero();
    }

    @Test
    void aDecisionNeverReachesAnotherPage() {
        List<Decision> decisions = List.of(dismissGrey777(OTHER_PAGE));

        PageDecisions applied = PageDecisions.of(page(), decisions);
        Totals totals = Totals.of(List.of(scanned(page())), FailOn.AAA, decisions);

        assertThat(applied).isEqualTo(PageDecisions.NONE);
        assertThat(totals.failing()).isEqualTo(3);
        assertThat(totals.dismissed()).isZero();
    }

    @Test
    void decidedNeedsAHumanItemsAreNoLongerOpen() {
        List<Decision> decisions = List.of(
                on(PAGE, FindingKey.key(overGradient()), FindingKey.fingerprint(overGradient()), Decision.Kind.MEETS),
                on(PAGE, "identical-links-same-purpose|a.more", "<x>", Decision.Kind.DOES_NOT_MEET));

        PageDecisions applied = PageDecisions.of(page(), decisions);
        Totals totals = Totals.of(List.of(scanned(page())), FailOn.AAA, decisions);

        assertThat(applied.decided()).hasSize(2);
        assertThat(totals.needsHuman()).isEqualTo(2);
        assertThat(totals.needsHumanOpen()).isZero();
        assertThat(totals.failing()).as("deciding a needs-a-human item changes no failure").isEqualTo(3);
    }

    /** Only false-positive and not-applicable dismiss a failure; "meets" on a failure changes nothing. */
    @Test
    void meetsOnAFailureIsNotUsed() {
        List<Decision> decisions = List.of(on(PAGE, FindingKey.key(grey777()), FindingKey.fingerprint(grey777()),
                Decision.Kind.MEETS));

        PageDecisions applied = PageDecisions.of(page(), decisions);

        assertThat(applied.notUsed()).hasSize(1);
        assertThat(applied.dismissed()).isEmpty();
        assertThat(Totals.of(List.of(scanned(page())), FailOn.AAA, decisions).failing()).isEqualTo(3);
    }

    @Test
    void aDecisionMatchingNothingIsNoLongerFound() {
        Decision gone = on(PAGE, "text-contrast|main > p.gone", "Gone|#777777|#ffffff", Decision.Kind.FALSE_POSITIVE);

        PageDecisions applied = PageDecisions.of(page(), List.of(gone));

        assertThat(applied.noLongerFound()).containsExactly(gone);
    }

    @Test
    void withoutDecisionsTheCountsAreAsBefore() {
        Totals totals = Totals.of(List.of(scanned(page())), FailOn.AA);

        assertThat(totals.failing()).isEqualTo(2);
        assertThat(totals.dismissed()).isZero();
        assertThat(totals.needsHumanOpen()).isEqualTo(totals.needsHuman()).isEqualTo(2);
    }
}
