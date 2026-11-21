package dev.probe.summary;

import dev.probe.audit.AuditReport;
import dev.probe.audit.AuditReport.Axe;
import dev.probe.audit.AuditReport.Conditions;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.Fix;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.NotTested;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.AuditReport.Summary;
import dev.probe.audit.AuditReport.Target;
import dev.probe.audit.AuditReport.Tool;
import dev.probe.audit.AuditReport.UnavailableFix;
import dev.probe.audit.AuditReport.UnavailableReason;
import dev.probe.probes.contrast.Caution;
import dev.probe.probes.contrast.SkipReason;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import tools.jackson.databind.json.JsonMapper;

/** Small hand-built reports for the summary tests, with values worked out from WCAG by hand. */
public final class Reports {

    public static final JsonMapper JSON = JsonMapper.builder().build();

    private Reports() {}

    /** #777 on white: 4.478:1, misses AA and AAA, both fixes verified. */
    public static ContrastFinding grey777() {
        return new ContrastFinding("contrast", List.of("1.4.3", "1.4.6"), "main > p", "Grey 777", 16, 400, false,
                "#777777", "#ffffff", 4.478, 4.5, 7,
                null,
                List.of(new Fix("AA", "#767676", "color", "color: #767676;", 4.542),
                        new Fix("AAA", "#595959", "color", "color: #595959;", 7.004)),
                List.of(),
                null);
    }

    /** #5a5a5a on white: 6.897:1, meets AA, misses only AAA. */
    public static ContrastFinding grey5a() {
        return new ContrastFinding("contrast", List.of("1.4.6"), "main > p.muted", "Grey 5a", 16, 400, false,
                "#5a5a5a", "#ffffff", 6.897, 4.5, 7,
                null,
                List.of(new Fix("AAA", "#595959", "color", "color: #595959;", 7.004)),
                List.of(),
                null);
    }

    /** Text at 20% opacity: no colour can reach either level. */
    public static ContrastFinding ghost() {
        return new ContrastFinding("contrast", List.of("1.4.3", "1.4.6"), "p.ghost", "Ghost", 16, 400, false,
                "#00000033", "#ffffff", 1.5, 4.5, 7,
                null,
                List.of(),
                List.of(new UnavailableFix("AA", UnavailableReason.UNREACHABLE_BY_COLOUR),
                        new UnavailableFix("AAA", UnavailableReason.UNREACHABLE_BY_COLOUR)),
                null);
    }

    public static HumanReview overGradient() {
        return new HumanReview("contrast", Caution.NON_UNIFORM_GROUND, "span.hero", "Over a gradient",
                "#000000", "#333333", 1.66, 21, 4.5, 7, null);
    }

    public static AuditReport report(String url, List<ContrastFinding> failed, List<HumanReview> needsHuman,
            List<NotTested> notTested) {
        return new AuditReport(
                MarkdownSummary.NOTICE,
                new Tool("probe", "test"),
                new Target(url, url, "Test page", Instant.parse("2026-11-21T12:00:00Z")),
                new Conditions("Chromium 140.0", 1280, 720, "light", true, "load event", 1, null),
                new Summary(failed.size(), needsHuman.size(), 0, notTested.size(), 3),
                failed, needsHuman, List.of(), notTested, List.of(), null, null);
    }

    /** An axe-core finding at the given WCAG level. */
    public static RuleFinding rule(String id, String criterion, String level, String selector, String helpUrl,
            List<String> messages) {
        return new RuleFinding("axe", id, List.of(criterion), level, "serious", "Rule " + id, helpUrl, selector,
                "<x>", messages, null);
    }

    public static AuditReport withAxe(AuditReport report, List<RuleFinding> failed, List<RuleFinding> needsHuman) {
        return report.withAxe(new Axe("4.14.1", 57, 0, failed, needsHuman));
    }

    public static NotTested hidden() {
        return new NotTested("contrast", "div > p", "Hidden", SkipReason.HIDDEN);
    }

    public static PageOutcome scanned(AuditReport report) {
        return new PageOutcome(report.target().requestedUrl(), 0, Optional.of(report), "");
    }

    /** Writes one page into a results folder the way action.yml does. */
    public static void writePage(Path folder, int number, String url, int exitCode, String stdout, String stderr)
            throws IOException {
        String base = String.format("page-%03d", number);
        Files.writeString(folder.resolve(base + ".url"), url + "\n", StandardCharsets.UTF_8);
        Files.writeString(folder.resolve(base + ".exit"), exitCode + "\n", StandardCharsets.UTF_8);
        Files.writeString(folder.resolve(base + ".json"), stdout, StandardCharsets.UTF_8);
        Files.writeString(folder.resolve(base + ".err"), stderr, StandardCharsets.UTF_8);
    }
}
