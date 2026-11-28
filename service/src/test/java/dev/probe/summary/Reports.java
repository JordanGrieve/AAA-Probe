package dev.probe.summary;

import dev.probe.audit.AuditReport;
import dev.probe.audit.AuditReport.About;
import dev.probe.audit.AuditReport.Axe;
import dev.probe.audit.AuditReport.RuleGroup;
import dev.probe.audit.AuditReport.Conditions;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.ContrastGroup;
import dev.probe.audit.AuditReport.Fix;
import dev.probe.audit.AuditReport.FixGroup;
import dev.probe.audit.AuditReport.FixGroupKind;
import dev.probe.audit.AuditReport.GroupFix;
import dev.probe.audit.AuditReport.GroupUnavailableFix;
import dev.probe.audit.AuditReport.GroupUnavailableReason;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.NotTested;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.AuditReport.Summary;
import dev.probe.audit.AuditReport.Target;
import dev.probe.audit.AuditReport.Tool;
import dev.probe.audit.AuditReport.UnavailableFix;
import dev.probe.audit.AuditReport.UnavailableReason;
import dev.probe.audit.CoverageMap;
import dev.probe.audit.RuleContent;
import dev.probe.probes.contrast.Caution;
import dev.probe.probes.contrast.SkipReason;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import tools.jackson.databind.json.JsonMapper;

/** Small hand-built reports for the summary tests, with values worked out from WCAG by hand. */
public final class Reports {

    public static final JsonMapper JSON = JsonMapper.builder().build();

    /** What every contrast finding carries: the contrast rule's entry in content/rules.json. */
    public static final About CONTRAST = RuleContent.about(RuleContent.CONTRAST_RULE);

    private Reports() {}

    /** #777 on white: 4.478:1, misses AA and AAA, both fixes verified. */
    public static ContrastFinding grey777() {
        return new ContrastFinding("contrast", List.of("1.4.3", "1.4.6"), "main > p", "Grey 777", 16, 400, false,
                "#777777", "#ffffff", 4.478, 4.5, 7,
                null,
                List.of(new Fix("AA", "#767676", "color", "color: #767676;", 4.542),
                        new Fix("AAA", "#595959", "color", "color: #595959;", 7.004)),
                List.of(),
                null,
                CONTRAST);
    }

    /** #5a5a5a on white: 6.897:1, meets AA, misses only AAA. */
    public static ContrastFinding grey5a() {
        return new ContrastFinding("contrast", List.of("1.4.6"), "main > p.muted", "Grey 5a", 16, 400, false,
                "#5a5a5a", "#ffffff", 6.897, 4.5, 7,
                null,
                List.of(new Fix("AAA", "#595959", "color", "color: #595959;", 7.004)),
                List.of(),
                null,
                CONTRAST);
    }

    /** Text at 20% opacity: no colour can reach either level. */
    public static ContrastFinding ghost() {
        return new ContrastFinding("contrast", List.of("1.4.3", "1.4.6"), "p.ghost", "Ghost", 16, 400, false,
                "#00000033", "#ffffff", 1.5, 4.5, 7,
                null,
                List.of(),
                List.of(new UnavailableFix("AA", UnavailableReason.UNREACHABLE_BY_COLOUR),
                        new UnavailableFix("AAA", UnavailableReason.UNREACHABLE_BY_COLOUR)),
                null,
                CONTRAST);
    }

    /** The first real-site scan's grey: one lighter colour clears it on three grounds. */
    public static FixGroup greyGroup() {
        return new FixGroup("contrast-9397ab-aaa", FixGroupKind.CONTRAST, "AAA", List.of("1.4.6"), 15,
                List.of("nav a"), List.of(0), new ContrastGroup("#9397ab", List.of("#151825", "#161826", "#232532"),
                        List.of(new GroupFix("AAA", "#abb0c4", 7.05)), List.of()),
                null, CONTRAST);
    }

    /** An AA group with both colours verified. */
    public static FixGroup grey777Group() {
        return new FixGroup("contrast-777777-aa", FixGroupKind.CONTRAST, "AA", List.of("1.4.3", "1.4.6"), 2,
                List.of("main > p", "aside > p"), List.of(1, 2), new ContrastGroup("#777777", List.of("#ffffff"),
                        List.of(new GroupFix("AA", "#767676", 4.54), new GroupFix("AAA", "#595959", 7.0)), List.of()),
                null, CONTRAST);
    }

    /** One grey on a dark and a light ground: no single colour. */
    public static FixGroup bothSidesGroup() {
        return new FixGroup("contrast-888888-aa", FixGroupKind.CONTRAST, "AA", List.of("1.4.3", "1.4.6"), 2,
                List.of("p.dark", "p.light"), List.of(3, 4), new ContrastGroup("#888888", List.of("#333333", "#bbbbbb"),
                        List.of(), List.of(new GroupUnavailableFix("AA", GroupUnavailableReason.NO_SINGLE_COLOUR),
                                new GroupUnavailableFix("AAA", GroupUnavailableReason.NO_SINGLE_COLOUR))),
                null, CONTRAST);
    }

    public static FixGroup axeGroup(String rule, String criterion, String level, int count) {
        return new FixGroup("axe-rule-" + rule, FixGroupKind.AXE_RULE, level, List.of(criterion), count,
                List.of("img"), List.of(0), null, new RuleGroup(rule, "Rule " + rule, null),
                aboutOf(rule));
    }

    public static HumanReview overGradient() {
        return new HumanReview("contrast", Caution.NON_UNIFORM_GROUND, "span.hero", "Over a gradient",
                "#000000", "#333333", 1.66, 21, 4.5, 7, null, CONTRAST);
    }

    /**
     * A contrast-only report, with the coverage a real one would have had if axe had not run:
     * contrast's criteria checked, every other criterion not checked.
     */
    public static AuditReport report(String url, List<ContrastFinding> failed, List<HumanReview> needsHuman,
            List<NotTested> notTested) {
        AuditReport report = new AuditReport(
                AuditReport.SCHEMA_VERSION,
                MarkdownSummary.NOTICE,
                new Tool("probe", "test"),
                new Target(url, url, "Test page", Instant.parse("2026-11-21T12:00:00Z")),
                new Conditions("Chromium 140.0", 1280, 720, "light", true, "load event", 1, null),
                new Summary(failed.size(), needsHuman.size(), 0, notTested.size(), 3),
                failed, needsHuman, List.of(), notTested, List.of(), null, null, null, null, null, List.of(), null, null);
        return report.withCoverage(CoverageMap.of(report, Map.of()));
    }

    /**
     * The rule's entry in content/rules.json, or null for the made-up rule ids some tests use
     * (as in a report written before rule content existed).
     */
    private static About aboutOf(String rule) {
        try {
            return RuleContent.about(rule);
        } catch (IllegalArgumentException noEntry) {
            return null;
        }
    }

    /** An axe-core finding at the given WCAG level. */
    public static RuleFinding rule(String id, String criterion, String level, String selector, String helpUrl,
            List<String> messages) {
        return new RuleFinding("axe", id, List.of(criterion), level, "serious", "Rule " + id, helpUrl, selector,
                "<x>", messages, null, aboutOf(id));
    }

    public static AuditReport withAxe(AuditReport report, List<RuleFinding> failed, List<RuleFinding> needsHuman) {
        AuditReport withAxe = report.withAxe(new Axe("4.14.1", 57, 0, failed, needsHuman));
        // Coverage counts these findings' rules as the only ones that ran.
        Map<String, List<String>> rulesRun = new LinkedHashMap<>();
        Stream.concat(failed.stream(), needsHuman.stream()).forEach(f -> rulesRun.put(f.rule(), f.criteria()));
        return withAxe.withCoverage(CoverageMap.of(withAxe, rulesRun));
    }

    public static NotTested hidden() {
        return new NotTested("contrast", "div > p", "Hidden", SkipReason.HIDDEN);
    }

    public static PageOutcome scanned(AuditReport report) {
        return new PageOutcome(report.target().requestedUrl(), 0, Optional.of(report), "");
    }

    /** Writes one page into a results folder the way a scanning script does (ResultsFolder). */
    public static void writePage(Path folder, int number, String url, int exitCode, String stdout, String stderr)
            throws IOException {
        String base = String.format("page-%03d", number);
        Files.writeString(folder.resolve(base + ".url"), url + "\n", StandardCharsets.UTF_8);
        Files.writeString(folder.resolve(base + ".exit"), exitCode + "\n", StandardCharsets.UTF_8);
        Files.writeString(folder.resolve(base + ".json"), stdout, StandardCharsets.UTF_8);
        Files.writeString(folder.resolve(base + ".err"), stderr, StandardCharsets.UTF_8);
    }
}
