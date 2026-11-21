package dev.probe.summary;

import com.fasterxml.jackson.annotation.JsonProperty;
import dev.probe.audit.AuditReport;
import dev.probe.audit.AuditReport.Axe;
import dev.probe.audit.AuditReport.Conditions;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.ContrastGroup;
import dev.probe.audit.AuditReport.Coverage;
import dev.probe.audit.AuditReport.CoverageStatus;
import dev.probe.audit.AuditReport.CriterionCoverage;
import dev.probe.audit.AuditReport.Fix;
import dev.probe.audit.AuditReport.FixGroup;
import dev.probe.audit.AuditReport.FixGroupKind;
import dev.probe.audit.AuditReport.GroupUnavailableReason;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.NotTested;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.AuditReport.Settled;
import dev.probe.audit.AuditReport.UnavailableFix;
import dev.probe.audit.AuditReport.UnavailableReason;
import dev.probe.probes.contrast.InkReport.Limitation;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

/**
 * The job summary a GitHub Action run shows: totals for every page, then each page's
 * findings: what to fix first (the report's fix groups), contrast with its computed fixes, then
 * the other WCAG rules axe-core checked. Everything in it comes from the JSON reports, which stay
 * the full record; long lists are cut here and point there.
 *
 * <p>Wording follows HANDOFF §10: it says what was measured and never that a page passes.
 */
public final class MarkdownSummary {

    static final String NOTICE = "An automated scan can't show a page is accessible. It shows what was measured.";
    /** Rows per list per page. GitHub caps a step summary at 1 MiB. */
    static final int MAX_ROWS = 50;
    /** axe-core's rule pages. */
    static final String DEQUE_RULES = "https://dequeuniversity.com/rules/axe/";

    private MarkdownSummary() {}

    public static String render(List<PageOutcome> pages, FailOn failOn) {
        Totals totals = Totals.of(pages, failOn);
        List<String> lines = new ArrayList<>();
        lines.add("## Probe");
        lines.add("");
        lines.add("> " + NOTICE);
        lines.add("");
        lines.add("Fails the job on: " + failOn.describe() + ". " + verdict(totals, failOn));
        lines.add("");
        lines.add("| Page | Failed | Needs a human | Not tested | Exempt |");
        lines.add("|---|--:|--:|--:|--:|");
        for (PageOutcome page : pages) {
            lines.add(page.report()
                    .map(r -> {
                        Totals t = Totals.of(List.of(page), failOn);
                        return row(Markdown.escape(page.url()), t.failed(), t.needsHuman(), t.notTested(), t.exempt());
                    })
                    .orElse("| " + Markdown.escape(page.url()) + " | Not scanned | | | |"));
        }
        for (int i = 0; i < pages.size(); i++) {
            lines.add("");
            page(lines, i + 1, pages.get(i));
        }
        return String.join("\n", lines) + "\n";
    }

    /** One sentence on what decided the exit code. Never "passed": nothing here can show that. */
    static String verdict(Totals totals, FailOn failOn) {
        List<String> parts = new ArrayList<>();
        if (totals.unscanned() > 0) {
            parts.add("**" + plural(totals.unscanned(), "page") + " could not be scanned.**");
        }
        if (failOn == FailOn.NEVER) {
            parts.add("Report only: findings do not fail the job.");
        } else if (totals.failing() > 0) {
            parts.add("**" + plural(totals.failing(), "failure") + " at this level "
                    + (totals.failing() == 1 ? "fails" : "fail") + " the job.**");
        } else if (totals.pages() > totals.unscanned()) {
            parts.add("No measured text misses this level.");
        }
        return String.join(" ", parts);
    }

    private static String row(String page, int failed, int needsHuman, int notTested, int exempt) {
        return "| " + page + " | " + failed + " | " + needsHuman + " | " + notTested + " | " + exempt + " |";
    }

    private static void page(List<String> lines, int number, PageOutcome page) {
        lines.add("### " + number + ". " + Markdown.escape(page.url()));
        lines.add("");
        if (page.report().isEmpty()) {
            lines.add("**Not scanned.** " + Markdown.escape(page.error()));
            return;
        }
        AuditReport report = page.report().get();
        lines.add(conditions(report.conditions()));
        settling(lines, report.conditions().settled());
        limitations(lines, report.limitations());
        // A report written before coverage existed has none.
        if (report.coverage() != null) {
            lines.add("");
            lines.add(coverage(report.coverage()));
        }
        fixFirst(lines, report.fixGroups());
        failed(lines, report.failed());
        needsHuman(lines, report.needsHuman());
        notTested(lines, report.notTested());
        axe(lines, report.axe());
    }

    private static String conditions(Conditions c) {
        String scheme = c.colorScheme() + " colour scheme"
                + (c.colorSchemeTookEffect() ? "" : " (requested, but the page did not see it)");
        return "Measured in " + Markdown.escape(c.browser()) + " at " + c.viewportWidth() + "×" + c.viewportHeight()
                + ", " + scheme + ", after the " + Markdown.escape(c.waitedFor()) + ", from "
                + plural(c.screenshots(), "screenshot") + ".";
    }

    /** Says where settling the page fell short, because results below that point may be off. */
    private static void settling(List<String> lines, Settled settled) {
        if (settled == null) {
            return;
        }
        if (!settled.reachedBottom()) {
            lines.add("");
            lines.add("The page kept growing, so Probe stopped scrolling after " + plural(settled.scrollSteps(), "screen")
                    + ". Sections further down that appear on scroll may be listed as not tested.");
        }
        if (settled.animationsStillRunning() > 0) {
            lines.add("");
            lines.add(plural(settled.animationsStillRunning(), "animation")
                    + " had not finished when Probe measured. Text they move or fade may have been measured part-way.");
        }
    }

    private static void limitations(List<String> lines, List<Limitation> limitations) {
        if (limitations.isEmpty()) {
            return;
        }
        List<String> parts = limitations.stream()
                .map(l -> plural(l.count(), jsonName(l.kind()).replace('-', ' ')))
                .toList();
        lines.add("");
        lines.add("Not looked inside: " + String.join(", ", parts) + ".");
    }

    /**
     * The report's fix groups, one line each, in the report's order: by level, then by how many
     * failures one change clears. A report written before fix groups existed has none (null).
     */
    private static void fixFirst(List<String> lines, List<FixGroup> groups) {
        if (groups == null) {
            return;
        }
        lines.add("");
        lines.add("#### What to fix first (" + groups.size() + ")");
        if (groups.isEmpty()) {
            return;
        }
        lines.add("");
        List<FixGroup> shown = capped(groups);
        for (int i = 0; i < shown.size(); i++) {
            FixGroup group = shown.get(i);
            lines.add((i + 1) + ". " + (group.kind() == FixGroupKind.CONTRAST ? contrastGroup(group) : axeGroup(group)));
        }
        more(lines, groups.size());
        lines.add("");
        boolean anyColour = groups.stream().anyMatch(g -> g.contrast() != null && !g.contrast().fixes().isEmpty());
        lines.add("Ranked by WCAG level, then by how many failures one change clears."
                + (anyColour ? " Each shared colour was applied to every element in its group at once and measured"
                        + " again before it was listed." : ""));
    }

    /** "Change `#9397ab` to `#abb0c4` (verified, AAA): clears 15 failures", or why no one colour does. */
    private static String contrastGroup(FixGroup group) {
        ContrastGroup contrast = group.contrast();
        String ink = Markdown.code(contrast.ink());
        String failures = plural(group.count(), "failure");
        List<String> missing = contrast.unavailableFixes().stream()
                .map(u -> "no shared " + u.level() + " colour: " + groupUnavailable(u.reason()))
                .toList();
        if (contrast.fixes().isEmpty()) {
            return ink + " (" + group.level() + "): no single colour clears all " + failures + "; "
                    + String.join("; ", missing) + ". Each element's own fix is listed below.";
        }
        List<String> colours = contrast.fixes().stream()
                .map(fix -> Markdown.code(fix.colour()) + " (verified, " + fix.level() + ")")
                .toList();
        String line = "Change " + ink + " to " + String.join(" or ", colours) + ": clears " + failures;
        return missing.isEmpty() ? line : line + "; " + String.join("; ", missing);
    }

    private static String groupUnavailable(GroupUnavailableReason reason) {
        return switch (reason) {
            case UNREACHABLE_BY_COLOUR -> "no text colour reaches it on at least one ground";
            case NO_SINGLE_COLOUR -> "no one colour meets it on every ground";
            case FAILED_VERIFICATION -> "the shared colour did not hold up when measured again";
        };
    }

    /**
     * "Fix `image-alt` (1.1.1, A): 3 elements. Some images have no text alternative, …". axe
     * finds the problem and Probe's rule content says it in plain words; no fix is computed.
     */
    private static String axeGroup(FixGroup group) {
        List<String> where = new ArrayList<>(group.criteria());
        if (group.level() != null) {
            where.add(group.level());
        }
        String line = "Fix " + Markdown.code(group.axeRule().rule()) + " (" + Markdown.text(String.join(", ", where))
                + "): " + plural(group.count(), "element");
        // A report written before rule content existed has no about.
        return group.about() == null ? line : line + ". " + Markdown.escape(group.about().summary());
    }

    /**
     * One line on how much of WCAG 2.2 automation reached, so nobody reads the lists above as
     * the whole story. Counts, never a percentage or a score. 4.1.1, obsolete in WCAG 2.2, is
     * left out of both numbers.
     */
    static String coverage(Coverage coverage) {
        List<CriterionCoverage> current = coverage.criteria().stream()
                .filter(c -> c.status() != CoverageStatus.OBSOLETE)
                .toList();
        long reached = current.stream()
                .filter(c -> c.status() == CoverageStatus.CHECKED || c.status() == CoverageStatus.PARTLY_CHECKED)
                .count();
        return "Automated checks cover " + reached + " of " + current.size()
                + " WCAG 2.2 criteria at least in part; the other " + (current.size() - reached)
                + " need a person (see the report's coverage).";
    }

    private static void failed(List<String> lines, List<ContrastFinding> failed) {
        lines.add("");
        lines.add("#### Contrast: failed (" + failed.size() + ")");
        if (failed.isEmpty()) {
            return;
        }
        lines.add("");
        lines.add("| Text | Element | Ratio | Misses | AA fix | AAA fix |");
        lines.add("|---|---|--:|---|---|---|");
        for (ContrastFinding f : capped(failed)) {
            lines.add("| " + Markdown.text(f.text()) + " | " + Markdown.code(f.selector()) + " | "
                    + Markdown.ratio(f.ratio()) + " | " + misses(f) + " | "
                    + fix(f, "AA", f.ratio() >= f.requiredAa()) + " | "
                    + fix(f, "AAA", f.ratio() >= f.requiredAaa()) + " |");
        }
        more(lines, failed.size());
        lines.add("");
        lines.add("Each fix was applied in the page and measured again before it was listed.");
    }

    private static String misses(ContrastFinding f) {
        List<String> levels = new ArrayList<>();
        if (f.ratio() < f.requiredAa()) {
            levels.add("AA " + Markdown.required(f.requiredAa()));
        }
        if (f.ratio() < f.requiredAaa()) {
            levels.add("AAA " + Markdown.required(f.requiredAaa()));
        }
        return String.join(", ", levels);
    }

    private static String fix(ContrastFinding f, String level, boolean met) {
        if (met) {
            return "not needed";
        }
        Optional<Fix> fix = f.fixes().stream().filter(x -> x.level().equals(level)).findFirst();
        if (fix.isPresent()) {
            return Markdown.code(fix.get().css());
        }
        return f.unavailableFixes().stream()
                .filter(u -> u.level().equals(level))
                .map(UnavailableFix::reason)
                .findFirst()
                .map(MarkdownSummary::unavailable)
                .orElse("none");
    }

    private static String unavailable(UnavailableReason reason) {
        return switch (reason) {
            case UNREACHABLE_BY_COLOUR -> "none: no text colour reaches it on this ground";
            case FAILED_VERIFICATION -> "none: the computed colour did not hold up when measured again";
        };
    }

    private static void needsHuman(List<String> lines, List<HumanReview> reviews) {
        lines.add("");
        lines.add("#### Contrast: needs a human (" + reviews.size() + ")");
        if (reviews.isEmpty()) {
            return;
        }
        lines.add("");
        lines.add("| Text | Element | Ratio range | Needs (AA, AAA) | Why |");
        lines.add("|---|---|---|---|---|");
        for (HumanReview h : capped(reviews)) {
            lines.add("| " + Markdown.text(h.text()) + " | " + Markdown.code(h.selector()) + " | "
                    + Markdown.ratio(h.worstRatio()) + " to " + Markdown.ratio(h.bestRatio()) + " | "
                    + Markdown.required(h.requiredAa()) + ", " + Markdown.required(h.requiredAaa()) + " | "
                    + jsonName(h.reason()) + " |");
        }
        more(lines, reviews.size());
    }

    private static void notTested(List<String> lines, List<NotTested> notTested) {
        lines.add("");
        lines.add("#### Contrast: not tested (" + notTested.size() + ")");
        if (notTested.isEmpty()) {
            return;
        }
        // A TreeMap keeps its keys sorted, so the reasons always appear in the same order.
        Map<String, Integer> byReason = new TreeMap<>();
        notTested.forEach(n -> byReason.merge(jsonName(n.reason()), 1, Integer::sum));
        lines.add("");
        byReason.forEach((reason, count) -> lines.add("- " + reason + ": " + count));
    }

    /** The WCAG rules axe-core checked, other than contrast, which Probe measures itself. */
    private static void axe(List<String> lines, Axe axe) {
        if (axe == null) {
            return;
        }
        lines.add("");
        lines.add("#### Other WCAG rules: failed (" + axe.failed().size() + ")");
        lines.add("");
        String frames = axe.framesNotChecked() == 0 ? ""
                : " " + plural(axe.framesNotChecked(), "frame") + " could not be checked.";
        lines.add("Checked by axe-core " + Markdown.escape(axe.version()) + " (" + plural(axe.rulesRun(), "rule")
                + " run). axe describes each problem; Probe does not compute fixes for these rules yet." + frames);
        ruleTable(lines, axe.failed());
        if (!axe.needsHuman().isEmpty()) {
            lines.add("");
            lines.add("#### Other WCAG rules: needs a human (" + axe.needsHuman().size() + ")");
            ruleTable(lines, axe.needsHuman());
        }
    }

    private static void ruleTable(List<String> lines, List<RuleFinding> findings) {
        if (findings.isEmpty()) {
            return;
        }
        lines.add("");
        lines.add("| Rule | WCAG | Element | What axe found |");
        lines.add("|---|---|---|---|");
        for (RuleFinding f : capped(findings)) {
            lines.add("| " + rule(f) + " | " + Markdown.text(String.join(", ", f.criteria()) + " (" + f.level() + ")")
                    + " | " + Markdown.code(f.selector()) + " | " + found(f) + " |");
        }
        more(lines, findings.size());
    }

    /**
     * The rule name, linked to axe's page about it. The link comes from axe-core itself, never
     * from the scanned page, and is only made for Deque's own site.
     */
    private static String rule(RuleFinding f) {
        String name = Markdown.text(f.rule());
        String url = f.helpUrl();
        if (url != null && url.startsWith(DEQUE_RULES) && !url.contains(")") && !url.contains(" ")) {
            return "[" + name + "](" + url + ")";
        }
        return name;
    }

    /** axe's first message for the element; for "any of" rules the rest are the alternatives it also tried. */
    private static String found(RuleFinding f) {
        if (f.messages().isEmpty()) {
            return Markdown.text(f.description());
        }
        String first = Markdown.text(f.messages().getFirst());
        int others = f.messages().size() - 1;
        return others == 0 ? first : first + " (" + plural(others, "more check") + " in the JSON)";
    }

    private static <T> List<T> capped(List<T> items) {
        return items.size() <= MAX_ROWS ? items : items.subList(0, MAX_ROWS);
    }

    private static void more(List<String> lines, int size) {
        if (size > MAX_ROWS) {
            lines.add("");
            lines.add("…and " + (size - MAX_ROWS) + " more in the JSON report.");
        }
    }

    private static String plural(int count, String noun) {
        return count + " " + noun + (count == 1 ? "" : "s");
    }

    /** The name the JSON report uses for an enum value, such as "non-uniform-ground". */
    static String jsonName(Enum<?> value) {
        try {
            JsonProperty property = value.getDeclaringClass().getField(value.name()).getAnnotation(JsonProperty.class);
            return property == null ? value.name().toLowerCase(Locale.ROOT) : property.value();
        } catch (NoSuchFieldException e) {
            throw new IllegalStateException(e);
        }
    }
}
