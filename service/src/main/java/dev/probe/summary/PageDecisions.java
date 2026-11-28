package dev.probe.summary;

import dev.probe.audit.AuditReport;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.RuleFinding;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * What the people's decisions ({@code probe-decisions.json}) do to one page's report. A decision
 * matches a finding on the same page ({@code target.requestedUrl}) with the same key, and only
 * applies while the finding's fingerprint is the one it was made against.
 *
 * <p>Nothing is taken out of the report: a dismissed failure is still listed with the other
 * failures, and again here with the person's note. The only effect on the job is that a
 * dismissed failure no longer counts towards failing it.
 *
 * @param dismissed failed findings with a current false-positive or not-applicable decision
 * @param decided needs-a-human items with a current decision
 * @param stale decisions whose finding has changed since: not applied, so the finding counts
 *     as it would without one
 * @param notUsed decisions on a failed finding that don't dismiss it (meets, does-not-meet)
 * @param noLongerFound decisions for this page matching no failed or needs-a-human finding
 */
public record PageDecisions(List<Entry> dismissed, List<Entry> decided, List<Entry> stale, List<Entry> notUsed,
        List<Decision> noLongerFound) {

    public static final PageDecisions NONE = new PageDecisions(List.of(), List.of(), List.of(), List.of(), List.of());

    /**
     * A decision and the finding it matched.
     *
     * @param subject what the finding is about: its text for contrast, its rule for axe-core
     * @param selector the finding's element
     * @param fingerprintNow the finding's fingerprint in this report
     * @param failed whether the finding is a failure (otherwise it needs a human)
     */
    public record Entry(Decision decision, String subject, String selector, String fingerprintNow, boolean failed) {}

    /** Keys of the failed findings this page's decisions dismiss. */
    public Set<String> dismissedKeys() {
        Set<String> keys = new HashSet<>();
        dismissed.forEach(e -> keys.add(e.decision().key()));
        return keys;
    }

    /**
     * @param decisions every decision in the file; only those whose page is this report's
     *     {@code target.requestedUrl} are used
     */
    public static PageDecisions of(AuditReport report, List<Decision> decisions) {
        String page = report.target().requestedUrl();
        List<Decision> forPage = decisions.stream().filter(d -> d.page().equals(page)).toList();
        if (forPage.isEmpty()) {
            return NONE;
        }
        Map<String, Decision> byKey = new LinkedHashMap<>();
        forPage.forEach(d -> byKey.put(d.key(), d));
        Set<String> matched = new HashSet<>();
        List<Entry> dismissed = new ArrayList<>();
        List<Entry> decided = new ArrayList<>();
        List<Entry> stale = new ArrayList<>();
        List<Entry> notUsed = new ArrayList<>();

        List<Entry> found = new ArrayList<>();
        for (ContrastFinding f : report.failed()) {
            match(byKey, FindingKey.key(f), f.text(), f.selector(), FindingKey.fingerprint(f), true, found);
        }
        for (HumanReview f : report.needsHuman()) {
            match(byKey, FindingKey.key(f), f.text(), f.selector(), FindingKey.fingerprint(f), false, found);
        }
        if (report.axe() != null) {
            for (RuleFinding f : report.axe().failed()) {
                match(byKey, FindingKey.key(f), f.rule(), f.selector(), FindingKey.fingerprint(f), true, found);
            }
            for (RuleFinding f : report.axe().needsHuman()) {
                match(byKey, FindingKey.key(f), f.rule(), f.selector(), FindingKey.fingerprint(f), false, found);
            }
        }
        if (report.interaction() != null) {
            for (RuleFinding f : report.interaction().failed()) {
                match(byKey, FindingKey.key(f), f.rule(), f.selector(), FindingKey.fingerprint(f), true, found);
            }
            for (RuleFinding f : report.interaction().needsHuman()) {
                match(byKey, FindingKey.key(f), f.rule(), f.selector(), FindingKey.fingerprint(f), false, found);
            }
        }
        if (report.reflow() != null) {
            for (RuleFinding f : report.reflow().failed()) {
                match(byKey, FindingKey.key(f), f.rule(), f.selector(), FindingKey.fingerprint(f), true, found);
            }
            for (RuleFinding f : report.reflow().needsHuman()) {
                match(byKey, FindingKey.key(f), f.rule(), f.selector(), FindingKey.fingerprint(f), false, found);
            }
        }
        if (report.structure() != null) {
            for (RuleFinding f : report.structure().needsHuman()) {
                match(byKey, FindingKey.key(f), f.rule(), f.selector(), FindingKey.fingerprint(f), false, found);
            }
        }
        if (report.images() != null) {
            for (RuleFinding f : report.images().needsHuman()) {
                match(byKey, FindingKey.key(f), f.rule(), f.selector(), FindingKey.fingerprint(f), false, found);
            }
        }
        for (Entry entry : found) {
            matched.add(entry.decision().key());
            if (!entry.decision().fingerprint().equals(entry.fingerprintNow())) {
                stale.add(entry);
            } else if (!entry.failed()) {
                decided.add(entry);
            } else if (entry.decision().kind().dismissesFailure()) {
                dismissed.add(entry);
            } else {
                notUsed.add(entry);
            }
        }
        List<Decision> noLongerFound = forPage.stream().filter(d -> !matched.contains(d.key())).toList();
        return new PageDecisions(List.copyOf(dismissed), List.copyOf(decided), List.copyOf(stale), List.copyOf(notUsed),
                noLongerFound);
    }

    private static void match(Map<String, Decision> byKey, String key, String subject, String selector,
            String fingerprint, boolean failed, List<Entry> found) {
        Decision decision = byKey.get(key);
        if (decision != null) {
            found.add(new Entry(decision, subject, selector, fingerprint, failed));
        }
    }

    public boolean isEmpty() {
        return dismissed.isEmpty() && decided.isEmpty() && stale.isEmpty() && notUsed.isEmpty() && noLongerFound.isEmpty();
    }
}
