package dev.probe.summary;

import com.fasterxml.jackson.annotation.JsonProperty;
import dev.probe.audit.AuditReport;
import dev.probe.audit.AuditReport.Conditions;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.Fix;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.NotTested;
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
 * findings with their computed fixes. Everything in it comes from the JSON reports, which stay
 * the full record; long lists are cut here and point there.
 *
 * <p>Wording follows HANDOFF §10: it says what was measured and never that a page passes.
 */
public final class MarkdownSummary {

    static final String NOTICE = "An automated scan can't show a page is accessible. It shows what was measured.";
    /** Rows per list per page. GitHub caps a step summary at 1 MiB. */
    static final int MAX_ROWS = 50;

    private MarkdownSummary() {}

    public static String render(List<PageOutcome> pages, FailOn failOn) {
        Totals totals = Totals.of(pages, failOn);
        List<String> lines = new ArrayList<>();
        lines.add("## Probe: contrast");
        lines.add("");
        lines.add("> " + NOTICE);
        lines.add("");
        lines.add("Fails the job on: " + failOn.describe() + ". " + verdict(totals, failOn));
        lines.add("");
        lines.add("| Page | Failed | Needs a human | Not tested | Exempt |");
        lines.add("|---|--:|--:|--:|--:|");
        for (PageOutcome page : pages) {
            lines.add(page.report()
                    .map(r -> row(Markdown.escape(page.url()), r.failed().size(), r.needsHuman().size(),
                            r.notTested().size(), r.exempt().size()))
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
        limitations(lines, report.limitations());
        failed(lines, report.failed());
        needsHuman(lines, report.needsHuman());
        notTested(lines, report.notTested());
    }

    private static String conditions(Conditions c) {
        String scheme = c.colorScheme() + " colour scheme"
                + (c.colorSchemeTookEffect() ? "" : " (requested, but the page did not see it)");
        return "Measured in " + Markdown.escape(c.browser()) + " at " + c.viewportWidth() + "×" + c.viewportHeight()
                + ", " + scheme + ", after the " + Markdown.escape(c.waitedFor()) + ", from "
                + plural(c.screenshots(), "screenshot") + ".";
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

    private static void failed(List<String> lines, List<ContrastFinding> failed) {
        lines.add("");
        lines.add("#### Failed (" + failed.size() + ")");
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
        lines.add("#### Needs a human (" + reviews.size() + ")");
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
        lines.add("#### Not tested (" + notTested.size() + ")");
        if (notTested.isEmpty()) {
            return;
        }
        // A TreeMap keeps its keys sorted, so the reasons always appear in the same order.
        Map<String, Integer> byReason = new TreeMap<>();
        notTested.forEach(n -> byReason.merge(jsonName(n.reason()), 1, Integer::sum));
        lines.add("");
        byReason.forEach((reason, count) -> lines.add("- " + reason + ": " + count));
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
