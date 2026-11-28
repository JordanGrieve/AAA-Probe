package dev.probe.summary;

import com.fasterxml.jackson.annotation.JsonProperty;
import dev.probe.audit.AuditReport;
import dev.probe.audit.AuditReport.Axe;
import dev.probe.audit.AuditReport.Conditions;
import dev.probe.audit.AuditReport.Interaction;
import dev.probe.audit.AuditReport.Keyboard;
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
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;

/**
 * What probe summary prints, as Markdown for a CI run's summary page or any Markdown viewer:
 * totals for every page, then each page's
 * findings: what to fix first (the report's fix groups), contrast with its computed fixes, then
 * the other WCAG rules axe-core checked. Everything in it comes from the JSON reports, which stay
 * the full record; long lists are cut here and point there.
 *
 * <p>Wording follows HANDOFF §10: it says what was measured and never that a page passes.
 */
public final class MarkdownSummary {

    static final String NOTICE = "An automated scan can't show a page is accessible. It shows what was measured.";
    /** Rows per list per page: CI summary pages are capped in size (GitHub's at 1 MiB). */
    static final int MAX_ROWS = 50;
    /** axe-core's rule pages. */
    static final String DEQUE_RULES = "https://dequeuniversity.com/rules/axe/";

    /** W3C's Understanding pages, which Probe's keyboard and voice rules link to. */
    static final String W3C_UNDERSTANDING = "https://www.w3.org/WAI/WCAG22/Understanding/";

    private MarkdownSummary() {}

    public static String render(List<PageOutcome> pages, FailOn failOn) {
        return render(pages, failOn, DecisionsFile.NONE);
    }

    /** The whole summary when the decisions file can't be used: says why, so the summary isn't blank. */
    public static String decisionsProblem(String message) {
        return "## Probe\n\n**The decisions file could not be used, so nothing was summarised.** "
                + Markdown.escape(message) + "\n";
    }

    /**
     * @param decisions the people's decisions ({@code probe-decisions.json}); {@link
     *     DecisionsFile#NONE} when none were given, which leaves the summary as it was before
     *     decisions existed
     */
    public static String render(List<PageOutcome> pages, FailOn failOn, DecisionsFile decisions) {
        Totals totals = Totals.of(pages, failOn, decisions.decisions());
        List<String> lines = new ArrayList<>();
        lines.add("## Probe");
        lines.add("");
        lines.add("> " + NOTICE);
        lines.add("");
        lines.add("Fails the job on: " + failOn.describe() + ". " + verdict(totals, failOn));
        if (decisions.given()) {
            lines.add("");
            lines.add(decisionsLine(pages, decisions));
        }
        lines.add("");
        if (decisions.given()) {
            lines.add("| Page | Failed | Dismissed by your decisions | Needs a human | Needs a human, not decided | Not tested | Exempt |");
            lines.add("|---|--:|--:|--:|--:|--:|--:|");
        } else {
            lines.add("| Page | Failed | Needs a human | Not tested | Exempt |");
            lines.add("|---|--:|--:|--:|--:|");
        }
        for (PageOutcome page : pages) {
            Totals t = Totals.of(List.of(page), failOn, decisions.decisions());
            String url = Markdown.escape(page.url());
            if (page.report().isEmpty()) {
                lines.add("| " + url + " | Not scanned |" + " |".repeat(decisions.given() ? 5 : 3));
            } else if (decisions.given()) {
                lines.add(row(url, t.failed(), t.dismissed(), t.needsHuman(), t.needsHumanOpen(), t.notTested(), t.exempt()));
            } else {
                lines.add(row(url, t.failed(), t.needsHuman(), t.notTested(), t.exempt()));
            }
        }
        for (int i = 0; i < pages.size(); i++) {
            lines.add("");
            page(lines, i + 1, pages.get(i), decisions);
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
        } else if (totals.dismissed() > 0) {
            // Not "nothing misses this level": dismissed failures were measured missing it.
            parts.add("Once your decisions are applied, no failure at this level is left to fail the job.");
        } else if (totals.pages() > totals.unscanned()) {
            parts.add("No measured text misses this level.");
        }
        if (totals.dismissed() > 0) {
            parts.add(plural(totals.dismissed(), "failure") + (totals.dismissed() == 1 ? " was" : " were")
                    + " dismissed by your decisions; each is still listed below, with its note.");
        }
        return String.join(" ", parts);
    }

    /** Where the decisions came from, and any that are for pages this run didn't scan. */
    private static String decisionsLine(List<PageOutcome> pages, DecisionsFile decisions) {
        Set<String> scanned = new HashSet<>();
        pages.forEach(p -> p.report().ifPresent(r -> scanned.add(r.target().requestedUrl())));
        long elsewhere = decisions.decisions().stream().filter(d -> !scanned.contains(d.page())).count();
        String line = "Decisions: " + plural(decisions.decisions().size(), "decision") + " read from "
                + Markdown.code(decisions.source()) + ". A decision applies to its own page only, and only while the"
                + " element is as it was when the decision was made. Probe doesn't check the decisions themselves:"
                + " they are the notes of whoever made them, and git records who changed the file and when.";
        if (elsewhere > 0) {
            line += " " + plural((int) elsewhere, "decision") + (elsewhere == 1 ? " is" : " are")
                    + " for pages this run didn't scan, so " + (elsewhere == 1 ? "it was" : "they were") + " not used.";
        }
        return line;
    }

    private static String row(String page, int... counts) {
        StringBuilder row = new StringBuilder("| " + page + " |");
        for (int count : counts) {
            row.append(' ').append(count).append(" |");
        }
        return row.toString();
    }

    private static void page(List<String> lines, int number, PageOutcome page, DecisionsFile decisions) {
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
        interaction(lines, report.interaction());
        reflow(lines, report.reflow());
        structure(lines, report.structure());
        images(lines, report.images());
        if (decisions.given()) {
            yourDecisions(lines, PageDecisions.of(report, decisions.decisions()));
        }
    }

    /**
     * What the people's decisions did on this page. Every dismissal is listed with its note:
     * a dismissed failure never just disappears from the summary.
     */
    private static void yourDecisions(List<String> lines, PageDecisions applied) {
        if (applied.isEmpty()) {
            return;
        }
        lines.add("");
        lines.add("#### Your decisions");
        if (!applied.dismissed().isEmpty()) {
            lines.add("");
            lines.add("##### Dismissed by your decisions (" + applied.dismissed().size() + ")");
            lines.add("");
            lines.add("These failures are still in the lists above and in the report. They don't fail the job because"
                    + " someone recorded this decision about them. Probe measured them as failing and has not changed"
                    + " that.");
            decisionTable(lines, applied.dismissed());
        }
        if (!applied.decided().isEmpty()) {
            lines.add("");
            lines.add("##### Needs a human: decided (" + applied.decided().size() + ")");
            decisionTable(lines, applied.decided());
        }
        if (!applied.stale().isEmpty()) {
            lines.add("");
            lines.add("##### Decision needs a fresh look: the element changed (" + applied.stale().size() + ")");
            lines.add("");
            lines.add("Each element differs from when the decision was made, so the decision is not applied and the"
                    + " finding counts as it was found. Look at it again and record a new decision.");
            lines.add("");
            lines.add("| Finding | Element | Decision recorded | Note | Then | Now |");
            lines.add("|---|---|---|---|---|---|");
            for (PageDecisions.Entry e : capped(applied.stale())) {
                lines.add("| " + Markdown.text(e.subject()) + " | " + Markdown.code(e.selector()) + " | "
                        + e.decision().kind().words() + " | " + Markdown.escape(e.decision().note()) + " | "
                        + Markdown.code(e.decision().fingerprint()) + " | " + Markdown.code(e.fingerprintNow()) + " |");
            }
            more(lines, applied.stale().size());
        }
        if (!applied.notUsed().isEmpty()) {
            lines.add("");
            lines.add("##### Decisions not used (" + applied.notUsed().size() + ")");
            lines.add("");
            lines.add("Only false positive or not applicable dismiss a failure. Meets and doesn't meet are for items"
                    + " that need a human, so these change nothing.");
            decisionTable(lines, applied.notUsed());
        }
        if (!applied.noLongerFound().isEmpty()) {
            lines.add("");
            lines.add("##### No longer found (" + applied.noLongerFound().size() + ")");
            lines.add("");
            lines.add("Decisions for this page that match none of its failed or needs-a-human findings. The element"
                    + " may have been fixed, moved or removed. Remove them from the decisions file when they are no"
                    + " longer needed.");
            lines.add("");
            lines.add("| Finding | Decision | Note | By | Date |");
            lines.add("|---|---|---|---|---|");
            for (Decision d : capped(applied.noLongerFound())) {
                lines.add("| " + Markdown.code(d.key()) + " | " + d.kind().words() + " | " + Markdown.escape(d.note())
                        + " | " + by(d) + " | " + d.date() + " |");
            }
            more(lines, applied.noLongerFound().size());
        }
    }

    private static void decisionTable(List<String> lines, List<PageDecisions.Entry> entries) {
        lines.add("");
        lines.add("| Finding | Element | Decision | Note | By | Date |");
        lines.add("|---|---|---|---|---|---|");
        for (PageDecisions.Entry e : capped(entries)) {
            Decision d = e.decision();
            lines.add("| " + Markdown.text(e.subject()) + " | " + Markdown.code(e.selector()) + " | " + d.kind().words()
                    + " | " + Markdown.escape(d.note()) + " | " + by(d) + " | " + d.date() + " |");
        }
        more(lines, entries.size());
    }

    private static String by(Decision d) {
        return d.by() == null || d.by().isBlank() ? "not given" : Markdown.text(d.by());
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
        String line = "Fix " + Markdown.code(group.rule().rule()) + " (" + Markdown.text(String.join(", ", where))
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
        ruleTable(lines, axe.failed(), "What axe found");
        if (!axe.needsHuman().isEmpty()) {
            lines.add("");
            lines.add("#### Other WCAG rules: needs a human (" + axe.needsHuman().size() + ")");
            ruleTable(lines, axe.needsHuman(), "What axe found");
        }
    }

    /** Probe's keyboard walk and voice control checks, and how far Tab got. */
    private static void interaction(List<String> lines, Interaction interaction) {
        if (interaction == null) {
            return;
        }
        lines.add("");
        lines.add("#### Keyboard and voice control: failed (" + interaction.failed().size() + ")");
        lines.add("");
        lines.add(walked(interaction.keyboard()) + " Probe measured these; no fixes are computed for them.");
        ruleTable(lines, interaction.failed(), "What Probe found");
        if (!interaction.needsHuman().isEmpty()) {
            lines.add("");
            lines.add("#### Keyboard and voice control: needs a human (" + interaction.needsHuman().size() + ")");
            ruleTable(lines, interaction.needsHuman(), "What Probe found");
        }
    }

    /** The reflow check: what passed the window's edge with the page 320 pixels wide. */
    private static void reflow(List<String> lines, AuditReport.Reflow reflow) {
        if (reflow == null) {
            return;
        }
        lines.add("");
        lines.add("#### Reflow at " + reflow.width() + "px wide: failed (" + reflow.failed().size() + ")");
        lines.add("");
        lines.add(laidOut(reflow) + " Probe measured these; no fixes are computed for them.");
        ruleTable(lines, reflow.failed(), "What Probe found");
        if (!reflow.needsHuman().isEmpty()) {
            lines.add("");
            lines.add("#### Reflow at " + reflow.width() + "px wide: needs a human (" + reflow.needsHuman().size() + ")");
            ruleTable(lines, reflow.needsHuman(), "What Probe found");
        }
    }

    /** The page structure check: how many headings and landmarks, and what a person should look at. */
    private static void structure(List<String> lines, AuditReport.Structure structure) {
        if (structure == null) {
            return;
        }
        lines.add("");
        lines.add("#### Page structure: needs a human (" + structure.needsHuman().size() + ")");
        lines.add("");
        lines.add("The page has " + plural(structure.headings().size(), "heading") + " and "
                + plural(structure.landmarks().size(), "landmark") + ". Probe read these from Chromium's accessibility tree.");
        ruleTable(lines, structure.needsHuman(), "What Probe found");
    }

    /** The alt text alerts: how many pictures were read, and which alt text a person should look at. */
    private static void images(List<String> lines, AuditReport.Images images) {
        if (images == null) {
            return;
        }
        lines.add("");
        lines.add("#### Alt text: needs a human (" + images.needsHuman().size() + ")");
        lines.add("");
        lines.add("Probe read the alt text of " + plural(images.imagesChecked(), "picture") + " shown on the page.");
        ruleTable(lines, images.needsHuman(), "What Probe found");
    }

    /** How the page took the narrow window, in one sentence. */
    static String laidOut(AuditReport.Reflow reflow) {
        String at = "At " + reflow.width() + "px wide";
        if (reflow.pageWidth() <= reflow.width() && !reflow.cutOff()) {
            return at + " nothing reached past the window's right edge.";
        }
        String sentence = String.format(java.util.Locale.UK, "%s the page was %,dpx wide, %s", at, reflow.pageWidth(),
                reflow.cutOff() ? "and it cuts off what reaches past the window's right edge." : "so it scrolls sideways.");
        return reflow.limited() ? sentence + " Only the first 20 elements are listed." : sentence;
    }

    /** How the keyboard walk went, in one sentence. */
    static String walked(Keyboard keyboard) {
        int stops = keyboard.tabOrder().size();
        String frames = keyboard.framesEntered() == 0 ? ""
                : " " + plural(keyboard.framesEntered(), "frame") + " Tab went into could not be checked inside.";
        return switch (keyboard.ended()) {
            case END_OF_PAGE -> "Tab reached " + plural(stops, "stop") + " and the end of the page." + frames;
            case NO_STOPS -> "Tab reached nothing on the page.";
            case STOP_LIMIT -> "Tab was stopped after " + plural(stops, "stop") + ", the most Probe checks; the rest of the page was not walked." + frames;
            case TIME_LIMIT -> "Tab was stopped after " + plural(stops, "stop") + ", when the walk ran out of time; the rest of the page was not walked." + frames;
            case TRAPPED -> "Tab got stuck after " + plural(stops, "stop") + "; the rest of the page could not be reached." + frames;
        };
    }

    private static void ruleTable(List<String> lines, List<RuleFinding> findings, String foundHeading) {
        if (findings.isEmpty()) {
            return;
        }
        lines.add("");
        lines.add("| Rule | WCAG | Element | " + foundHeading + " |");
        lines.add("|---|---|---|---|");
        for (RuleFinding f : capped(findings)) {
            lines.add("| " + rule(f) + " | " + Markdown.text(String.join(", ", f.criteria()) + " (" + f.level() + ")")
                    + " | " + Markdown.code(f.selector()) + " | " + found(f) + " |");
        }
        more(lines, findings.size());
    }

    /**
     * The rule name, linked to the page about it. The link comes from axe-core or Probe itself,
     * never from the scanned page, and is only made for Deque's site and W3C's Understanding pages.
     */
    private static String rule(RuleFinding f) {
        String name = Markdown.text(f.rule());
        String url = f.helpUrl();
        if (url != null && (url.startsWith(DEQUE_RULES) || url.startsWith(W3C_UNDERSTANDING)) && !url.contains(")")
                && !url.contains(" ")) {
            return "[" + name + "](" + url + ")";
        }
        return name;
    }

    /**
     * axe's first message for the element; for "any of" rules the rest are the alternatives it
     * also tried. Probe's own messages are one account, so all of them.
     */
    private static String found(RuleFinding f) {
        if (f.messages().isEmpty()) {
            return Markdown.text(f.description());
        }
        if (!f.probe().equals("axe")) {
            return Markdown.text(String.join(" ", f.messages()));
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
