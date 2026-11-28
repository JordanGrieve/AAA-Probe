package dev.probe.audit;

import com.microsoft.playwright.Page;
import dev.probe.audit.AuditReport.Heading;
import dev.probe.audit.AuditReport.Landmark;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.AuditReport.Structure;
import dev.probe.audit.InteractionAudit.Rule;
import dev.probe.probes.structure.StructureProbe;
import dev.probe.probes.structure.StructureProbe.Block;
import dev.probe.probes.structure.StructureProbe.Read;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * The page structure check: the headings and landmarks the page gives assistive technology,
 * shown as an outline, and what a person should look at in them. Every finding needs a human:
 * whether a skipped level or a second level 1 heading is wrong depends on what the page means
 * (WCAG 1.3.1, 2.4.6 and 2.4.1 don't require any particular structure), so nothing is Failed.
 */
@Component
public class StructureAudit {

    static final String PROBE = "structure";
    private static final String UNDERSTANDING = "https://www.w3.org/WAI/WCAG22/Understanding/";

    static final Rule HEADING_LEVEL_SKIP = new Rule("heading-level-skip", PROBE, "A heading level is skipped",
            UNDERSTANDING + "info-and-relationships.html");
    static final Rule HEADING_EMPTY = new Rule("heading-empty", PROBE, "A heading has no text",
            UNDERSTANDING + "headings-and-labels.html");
    static final Rule HEADING_ONE = new Rule("heading-one", PROBE, "No level 1 heading, or more than one",
            UNDERSTANDING + "info-and-relationships.html");
    static final Rule LANDMARK_MAIN = new Rule("landmark-main", PROBE, "The page has no main landmark",
            UNDERSTANDING + "bypass-blocks.html");
    static final Rule CONTENT_OUTSIDE_LANDMARKS = new Rule("content-outside-landmarks", PROBE,
            "Content sits outside every landmark", UNDERSTANDING + "info-and-relationships.html");

    /** Every rule, in the order the report lists them in {@code rulesRun}. */
    static final List<Rule> RULES = List.of(HEADING_LEVEL_SKIP, HEADING_EMPTY, HEADING_ONE, LANDMARK_MAIN,
            CONTENT_OUTSIDE_LANDMARKS);

    private final StructureProbe probe;

    public StructureAudit(StructureProbe probe) {
        this.probe = probe;
    }

    /** Reads the page's structure. It doesn't change the page. */
    public Structure run(Page page) {
        return of(probe.read(page));
    }

    static Structure of(Read read) {
        List<RuleFinding> needsHuman = new ArrayList<>();

        StructureProbe.Heading previous = null;
        int levelOnes = 0;
        for (StructureProbe.Heading h : read.headings()) {
            if (h.text().isEmpty()) {
                needsHuman.add(InteractionAudit.finding(HEADING_EMPTY, h.selector(), h.html(), List.of(String.format(Locale.UK,
                        "It is a level %d heading with no text, so it names no section.", h.level()))));
            }
            if (previous != null && h.level() > previous.level() + 1) {
                needsHuman.add(InteractionAudit.finding(HEADING_LEVEL_SKIP, h.selector(), h.html(), List.of(skipped(previous, h))));
            }
            if (h.level() == 1 && ++levelOnes > 1) {
                needsHuman.add(InteractionAudit.finding(HEADING_ONE, h.selector(), h.html(), List.of(String.format(Locale.UK,
                        "It is the page's %s level 1 heading. Check that one level 1 heading says what the whole page is"
                                + " about, and that this one shouldn't be a level lower.", ordinal(levelOnes)))));
            }
            previous = h;
        }
        if (levelOnes == 0) {
            needsHuman.add(InteractionAudit.finding(HEADING_ONE, "html", "<html>", List.of(read.headings().isEmpty()
                    ? "The page has no headings at all, so people can't move through it by heading or see how it is divided."
                    : "The page has no level 1 heading, so no heading says what the whole page is about.")));
        }

        if (read.landmarks().stream().noneMatch(l -> l.role().equals("main"))) {
            needsHuman.add(InteractionAudit.finding(LANDMARK_MAIN, "html", "<html>", List.of(
                    "The page has no main landmark, so people using a screen reader can't jump straight to its main content.")));
        }
        for (Block block : read.outside()) {
            needsHuman.add(InteractionAudit.finding(CONTENT_OUTSIDE_LANDMARKS, block.selector(), block.html(), List.of(
                    "Its text (“" + block.text() + "”) isn't inside any landmark, so people who move around the page"
                            + " by landmark may miss it.")));
        }

        List<Heading> headings = read.headings().stream()
                .map(h -> new Heading(h.level(), h.text(), h.selector(), h.html(), null)).toList();
        List<Landmark> landmarks = read.landmarks().stream()
                .map(l -> new Landmark(l.role(), l.name(), l.selector(), l.html(), null)).toList();
        return new Structure(RULES.stream().map(Rule::id).toList(), headings, landmarks, read.outsideLimited(),
                List.copyOf(needsHuman));
    }

    private static String skipped(StructureProbe.Heading previous, StructureProbe.Heading now) {
        String quoted = previous.text().isEmpty() ? "" : " (“" + previous.text() + "”)";
        String missing = now.level() - previous.level() == 2
                ? "level " + (previous.level() + 1) + " is skipped"
                : "levels " + (previous.level() + 1) + " to " + (now.level() - 1) + " are skipped";
        return String.format(Locale.UK, "It is a level %d heading straight after a level %d heading%s, so %s.",
                now.level(), previous.level(), quoted, missing);
    }

    private static String ordinal(int n) {
        int lastTwo = n % 100;
        String suffix = lastTwo >= 11 && lastTwo <= 13 ? "th" : switch (n % 10) {
            case 1 -> "st";
            case 2 -> "nd";
            case 3 -> "rd";
            default -> "th";
        };
        return n + suffix;
    }
}
