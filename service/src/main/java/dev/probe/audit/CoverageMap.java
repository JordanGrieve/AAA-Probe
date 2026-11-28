package dev.probe.audit;

import dev.probe.audit.AuditReport.CheckedBy;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.Coverage;
import dev.probe.audit.AuditReport.CoverageStatus;
import dev.probe.audit.AuditReport.CriterionCoverage;
import dev.probe.audit.AuditReport.HumanReview;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * How far Probe's automated checks reach each WCAG 2.2 success criterion, from
 * {@code content/wcag.json} (packaged into the jar under {@code content/}), and the report's
 * {@link Coverage} section built from it for one page.
 *
 * <p>The file holds each criterion's status and what a person still has to check. Which rules
 * check a criterion is not written there: Probe's own rules' criteria (contrast, keyboard,
 * voice) come from {@code content/rules.json}, and axe-core's from the tags of the rules that
 * actually ran.
 */
public final class CoverageMap {

    static final String FILE = "content/wcag.json";

    /** Probe audits every level; the contrast probe and axe both run A, AA and AAA checks. */
    static final List<String> LEVELS = List.of("A", "AA", "AAA");

    /** One success criterion as written in the file. */
    record Criterion(String criterion, String name, String level, CoverageStatus status, String note) {}

    record WcagFile(String description, List<Criterion> criteria) {}

    private static final List<Criterion> CRITERIA = load();

    private CoverageMap() {}

    /** Every criterion in the file, in WCAG order. */
    static List<Criterion> criteria() {
        return CRITERIA;
    }

    /**
     * The coverage section for one audited page.
     *
     * @param report the page's report, with its findings and, when they ran, the keyboard and
     *     voice rules ({@code interaction.rulesRun})
     * @param axeRulesRun every axe rule that ran on the page, mapped to the criteria its tags
     *     name; empty when axe did not run
     */
    public static Coverage of(AuditReport report, Map<String, List<String>> axeRulesRun) {
        List<String> contrastCriteria = RuleContent.about(RuleContent.CONTRAST_RULE).criteria();
        // Sorted by rule id, so a criterion's rules come out in the same order on every scan.
        Map<String, List<String>> axeRules = new TreeMap<>(axeRulesRun);
        List<CriterionCoverage> entries = new ArrayList<>();
        for (Criterion c : CRITERIA) {
            if (!LEVELS.contains(c.level())) {
                continue;
            }
            List<CheckedBy> rules = new ArrayList<>();
            if (contrastCriteria.contains(c.criterion())) {
                rules.add(new CheckedBy("contrast", RuleContent.CONTRAST_RULE));
            }
            axeRules.forEach((rule, criteria) -> {
                if (criteria.contains(c.criterion())) {
                    rules.add(new CheckedBy("axe", rule));
                }
            });
            if (report.interaction() != null) {
                for (String rule : report.interaction().rulesRun()) {
                    if (RuleContent.about(rule).criteria().contains(c.criterion())) {
                        rules.add(new CheckedBy(RuleContent.probe(rule), rule));
                    }
                }
            }
            if (report.images() != null) {
                for (String rule : report.images().rulesRun()) {
                    if (RuleContent.about(rule).criteria().contains(c.criterion())) {
                        rules.add(new CheckedBy(RuleContent.probe(rule), rule));
                    }
                }
            }
            if (report.structure() != null) {
                for (String rule : report.structure().rulesRun()) {
                    if (RuleContent.about(rule).criteria().contains(c.criterion())) {
                        rules.add(new CheckedBy(RuleContent.probe(rule), rule));
                    }
                }
            }
            if (report.reflow() != null) {
                for (String rule : report.reflow().rulesRun()) {
                    if (RuleContent.about(rule).criteria().contains(c.criterion())) {
                        rules.add(new CheckedBy(RuleContent.probe(rule), rule));
                    }
                }
            }
            entries.add(new CriterionCoverage(c.criterion(), c.name(), c.level(), status(c, rules), c.note(),
                    List.copyOf(rules), failed(report, c.criterion()), needsHuman(report, c.criterion())));
        }
        return new Coverage(LEVELS, entries);
    }

    /**
     * The file's status, except that a criterion whose rules did not run on this page is not
     * checked here, whatever the file says.
     */
    private static CoverageStatus status(Criterion c, List<CheckedBy> rules) {
        if (c.status() == CoverageStatus.OBSOLETE || !rules.isEmpty()) {
            return c.status();
        }
        return CoverageStatus.NOT_CHECKED;
    }

    private static int failed(AuditReport report, String criterion) {
        int count = (int) report.failed().stream().filter(f -> f.criteria().contains(criterion)).count();
        if (report.axe() != null) {
            count += (int) report.axe().failed().stream().filter(f -> f.criteria().contains(criterion)).count();
        }
        if (report.interaction() != null) {
            count += (int) report.interaction().failed().stream().filter(f -> f.criteria().contains(criterion)).count();
        }
        if (report.reflow() != null) {
            count += (int) report.reflow().failed().stream().filter(f -> f.criteria().contains(criterion)).count();
        }
        return count;
    }

    private static int needsHuman(AuditReport report, String criterion) {
        int count = (int) report.needsHuman().stream().filter(h -> criteriaAtStake(h).contains(criterion)).count();
        if (report.axe() != null) {
            count += (int) report.axe().needsHuman().stream().filter(f -> f.criteria().contains(criterion)).count();
        }
        if (report.interaction() != null) {
            count += (int) report.interaction().needsHuman().stream().filter(f -> f.criteria().contains(criterion)).count();
        }
        if (report.reflow() != null) {
            count += (int) report.reflow().needsHuman().stream().filter(f -> f.criteria().contains(criterion)).count();
        }
        if (report.structure() != null) {
            count += (int) report.structure().needsHuman().stream().filter(f -> f.criteria().contains(criterion)).count();
        }
        if (report.images() != null) {
            count += (int) report.images().needsHuman().stream().filter(f -> f.criteria().contains(criterion)).count();
        }
        return count;
    }

    /**
     * The contrast criteria a person must decide for this text: those its worst ground pixel
     * misses (1.4.3 below the AA ratio, 1.4.6 below the AAA ratio), as for a
     * {@link ContrastFinding}'s criteria.
     */
    static List<String> criteriaAtStake(HumanReview review) {
        List<String> criteria = new ArrayList<>();
        if (review.worstRatio() < review.requiredAa()) {
            criteria.add("1.4.3");
        }
        if (review.worstRatio() < review.requiredAaa()) {
            criteria.add("1.4.6");
        }
        return criteria;
    }

    private static List<Criterion> load() {
        try (InputStream in = CoverageMap.class.getClassLoader().getResourceAsStream(FILE)) {
            if (in == null) {
                throw new IllegalStateException("WCAG coverage map missing from the classpath: " + FILE);
            }
            JsonMapper json = JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
            return List.copyOf(json.readValue(in, WcagFile.class).criteria());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
