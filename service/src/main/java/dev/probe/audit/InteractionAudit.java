package dev.probe.audit;

import com.microsoft.playwright.Page;
import dev.probe.audit.AuditReport.About;
import dev.probe.audit.AuditReport.Interaction;
import dev.probe.audit.AuditReport.Keyboard;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.AuditReport.TabStop;
import dev.probe.audit.AuditReport.WalkEnded;
import dev.probe.probes.interaction.FieldLabel;
import dev.probe.probes.interaction.FocusChange;
import dev.probe.probes.interaction.InteractionProbe;
import dev.probe.probes.interaction.KeyboardWalk;
import dev.probe.probes.interaction.KeyboardWalk.Cover;
import dev.probe.probes.interaction.KeyboardWalk.Focused;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * Runs Probe's keyboard walk and voice control checks, and turns what they measured into
 * findings: one per element per rule, in the two states the brief defines.
 *
 * <p>Failed only where the measurement settles it: nothing changed on screen when focus
 * arrived (2.4.7), the indicator is smaller or fainter than 2.4.13 asks (unless it is the ring
 * the browser draws itself, which 2.4.13 exempts), focus was covered
 * (2.4.11, 2.4.12), focus could not get out of a loop (2.1.2), or a field's visible label is
 * missing from its name (2.5.3). Everything that depends on what the page means (a clickable
 * look, the order, a long label) is left to a person.
 */
@Component
public class InteractionAudit {

    static final String KEYBOARD = "keyboard";
    static final String VOICE = "voice";

    /**
     * One of Probe's interaction rules. Its criteria, plain-words summary and owners are in
     * {@code content/rules.json}; its level is the lowest of its criteria's.
     *
     * @param description one line saying what is wrong, short enough to title a finding
     * @param helpUrl W3C's Understanding page for the main criterion
     */
    record Rule(String id, String probe, String description, String helpUrl) {}

    private static final String UNDERSTANDING = "https://www.w3.org/WAI/WCAG22/Understanding/";

    static final Rule FOCUS_VISIBLE = new Rule("focus-visible", KEYBOARD,
            "Keyboard focus doesn't show on screen", UNDERSTANDING + "focus-visible.html");
    static final Rule FOCUS_APPEARANCE = new Rule("focus-appearance", KEYBOARD,
            "The focus indicator is too small or too faint",
            UNDERSTANDING + "focus-appearance.html");
    static final Rule FOCUS_NOT_OBSCURED = new Rule("focus-not-obscured", KEYBOARD,
            "A control with keyboard focus is completely hidden",
            UNDERSTANDING + "focus-not-obscured-minimum.html");
    static final Rule FOCUS_PARTLY_OBSCURED = new Rule("focus-partly-obscured", KEYBOARD,
            "A control with keyboard focus is partly hidden",
            UNDERSTANDING + "focus-not-obscured-enhanced.html");
    static final Rule KEYBOARD_TRAP = new Rule("keyboard-trap", KEYBOARD,
            "Keyboard focus gets stuck", UNDERSTANDING + "no-keyboard-trap.html");
    static final Rule POINTER_ONLY = new Rule("pointer-only", KEYBOARD,
            "It looks clickable, but Tab never reaches it", UNDERSTANDING + "keyboard.html");
    static final Rule TABINDEX_POSITIVE = new Rule("tabindex-positive", KEYBOARD,
            "A positive tabindex changes the keyboard order", UNDERSTANDING + "focus-order.html");
    static final Rule FOCUS_ORDER_JUMP = new Rule("focus-order-jump", KEYBOARD,
            "Keyboard focus jumps back up the page", UNDERSTANDING + "focus-order.html");
    static final Rule SKIP_LINK_TARGET = new Rule("skip-link-target", KEYBOARD,
            "A skip link goes nowhere, or to something not shown", UNDERSTANDING + "bypass-blocks.html");
    static final Rule FIELD_LABEL_IN_NAME = new Rule("field-label-in-name", VOICE,
            "A form field's name leaves out its visible label", UNDERSTANDING + "label-in-name.html");

    /** Every rule, in the order the report lists them in {@code rulesRun}. */
    static final List<Rule> RULES = List.of(FOCUS_VISIBLE, FOCUS_APPEARANCE, FOCUS_NOT_OBSCURED,
            FOCUS_PARTLY_OBSCURED, KEYBOARD_TRAP, POINTER_ONLY, TABINDEX_POSITIVE, FOCUS_ORDER_JUMP,
            SKIP_LINK_TARGET, FIELD_LABEL_IN_NAME);

    private static final List<String> LEVEL_ORDER = List.of("A", "AA", "AAA");

    private final InteractionProbe probe;

    public InteractionAudit(InteractionProbe probe) {
        this.probe = probe;
    }

    /** Walks the page with Tab, then reads its form fields. The page must be at rest, at the top. */
    public Interaction run(Page page) {
        KeyboardWalk walk = probe.walk(page);
        List<FieldLabel> labels = probe.fieldLabels(page);
        return of(walk, labels);
    }

    /** The report's section for what the probe measured. */
    static Interaction of(KeyboardWalk walk, List<FieldLabel> labels) {
        List<RuleFinding> failed = new ArrayList<>();
        List<RuleFinding> needsHuman = new ArrayList<>();

        Focused previous = null;
        for (KeyboardWalk.TabStop stop : walk.stops()) {
            Focused f = stop.focused();
            if (f.kind().equals("frame")) {
                continue;
            }
            focusFindings(f, stop.change(), failed);
            if (previous != null && jumpedUp(previous, f)) {
                needsHuman.add(finding(FOCUS_ORDER_JUMP, f.selector(), f.html(), List.of(String.format(Locale.UK,
                        "Focus moved %,d px back up the page, from %s to this.",
                        Math.round(previous.pageTop() - f.pageTop()), called(previous)))));
            }
            if (!f.pinned()) {
                previous = f;
            }
        }

        if (walk.ended() == KeyboardWalk.Ended.TRAPPED && !walk.loop().isEmpty()) {
            List<Focused> round = walk.loop().stream().map(i -> walk.stops().get(i).focused()).toList();
            Focused first = round.getFirst();
            failed.add(finding(KEYBOARD_TRAP, first.selector(), first.html(), List.of(
                    String.format(Locale.UK, "Tab went round %s and back, and Escape then Tab didn't get out.",
                            round.size() == 1 ? "this one element" : round.size() + " elements: "
                                    + round.stream().map(InteractionAudit::called).collect(Collectors.joining(", "))),
                    "The rest of the page could not be reached with the keyboard.")));
        }

        KeyboardWalk.AfterWalk after = walk.afterWalk();
        if (walk.ended() == KeyboardWalk.Ended.END_OF_PAGE || walk.ended() == KeyboardWalk.Ended.NO_STOPS) {
            // Only when Tab reached everything it could: otherwise "never reached" might just be "not yet".
            for (KeyboardWalk.Element e : after.pointerOnly()) {
                needsHuman.add(finding(POINTER_ONLY, e.selector(), e.html(), List.of(
                        "It has its own pointer cursor, so it looks clickable, but Tab never reached it.",
                        "If clicking it does something, check that a keyboard can do it too.")));
            }
        }
        for (KeyboardWalk.Tabindexed t : after.tabindexes()) {
            needsHuman.add(finding(TABINDEX_POSITIVE, t.selector(), t.html(), List.of(String.format(Locale.UK,
                    "Its tabindex is %d, so Tab reaches it before everything with tabindex 0 or none, wherever it is on the page.",
                    t.tabindex()))));
        }
        KeyboardWalk.SkipLink skip = after.skipLink();
        if (skip != null && !(skip.targetFound() && skip.targetShown())) {
            needsHuman.add(finding(SKIP_LINK_TARGET, skip.selector(), skip.html(), List.of(skip.targetFound()
                    ? "It goes to " + skip.href() + ", which is on the page but not shown, so following it may skip nothing."
                    : "It goes to " + skip.href() + ", but nothing on the page has that id or name, so it goes nowhere.")));
        }

        for (FieldLabel field : labels) {
            String message = field.name().isEmpty()
                    ? "Its visible label is “" + field.label() + "”, but it has no name that assistive technology or voice control can use, so saying the label won't reach it."
                    : "Its visible label is “" + field.label() + "”, but the name assistive technology and voice control get is “" + field.name()
                            + "”, so saying the label in voice control won't reach it.";
            if (field.longLabel()) {
                needsHuman.add(finding(FIELD_LABEL_IN_NAME, field.selector(), field.html(), List.of(message,
                        "The label is long, so people may not say all of it: check whether its name holds the words they would say.")));
            } else {
                failed.add(finding(FIELD_LABEL_IN_NAME, field.selector(), field.html(), List.of(message)));
            }
        }

        List<TabStop> order = walk.stops().stream().map(s -> new TabStop(s.index(), s.focused().selector(),
                s.focused().html(), s.focused().name(), s.focused().role(), s.focused().kind().equals("frame"), null)).toList();
        Keyboard keyboard = new Keyboard(ended(walk.ended()), InteractionProbe.MAX_STOPS, walk.framesEntered(), order);
        return new Interaction(RULES.stream().map(Rule::id).toList(), keyboard, List.copyOf(failed), List.copyOf(needsHuman));
    }

    /** What focus showed on this element: seen at all, seen clearly enough, and not covered. */
    private static void focusFindings(Focused f, FocusChange change, List<RuleFinding> failed) {
        if (f.visible() == null) {
            failed.add(finding(FOCUS_VISIBLE, f.selector(), f.html(), List.of(
                    "Focus moved to it, but no part of it was inside the window, so where focus is couldn't be seen.")));
            return;
        }
        Cover cover = f.cover();
        if (cover != null && cover.sampled() > 0 && cover.covered() == cover.sampled()) {
            failed.add(finding(FOCUS_NOT_OBSCURED, f.selector(), f.html(), List.of(
                    "With focus on it, every point tested on it was covered by " + cover.coveredBy() + ".")));
            return;
        }
        if (cover != null && cover.covered() > 0) {
            failed.add(finding(FOCUS_PARTLY_OBSCURED, f.selector(), f.html(), List.of(String.format(Locale.UK,
                    "With focus on it, %d of the %d points tested on it were covered by %s.",
                    cover.covered(), cover.sampled(), cover.coveredBy()))));
        }
        if (change == null) {
            return;
        }
        if (!change.visible()) {
            failed.add(finding(FOCUS_VISIBLE, f.selector(), f.html(), List.of(
                    "Nothing on screen changed when it took focus: it and the area around it looked the same with focus and without.")));
        } else if (!change.meetsAppearance() && !f.browserRing()) {
            // The ring the browser draws itself is WCAG 2.4.13's exception: its look is the browser's, not the page's.
            failed.add(finding(FOCUS_APPEARANCE, f.selector(), f.html(), List.of(String.format(Locale.UK,
                    "Taking focus changed %,d px² by at least 3:1; a 2px outline around it would cover %,d px².",
                    change.contrastingPixels(), change.requiredPixels()))));
        }
    }

    /** Focus went back up the page by more than a window's height (neither stop fixed or sticky). */
    private static boolean jumpedUp(Focused previous, Focused now) {
        if (now.pinned() || now.viewport() == null || now.box() == null) {
            return false;
        }
        return previous.pageTop() - (now.pageTop() + now.box().height()) > now.viewport().height();
    }

    /** How a stop is named in a message: its accessible name, else its role, else its selector. */
    private static String called(Focused f) {
        if (!f.name().isEmpty()) {
            return "“" + f.name() + "”";
        }
        return f.role().isEmpty() ? f.selector() : "a " + f.role() + " with no name";
    }

    static RuleFinding finding(Rule rule, String selector, String html, List<String> messages) {
        About about = RuleContent.about(rule.id());
        return new RuleFinding(rule.probe(), rule.id(), about.criteria(), level(about.criteria()), null,
                rule.description(), rule.helpUrl(), selector, html, List.copyOf(messages), null, about);
    }

    /** The lowest WCAG level among the criteria. */
    static String level(List<String> criteria) {
        Map<String, String> levels = CoverageMap.criteria().stream()
                .collect(Collectors.toMap(CoverageMap.Criterion::criterion, CoverageMap.Criterion::level));
        return criteria.stream().map(levels::get).min((a, b) -> LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b))
                .orElseThrow();
    }

    private static WalkEnded ended(KeyboardWalk.Ended ended) {
        return switch (ended) {
            case END_OF_PAGE -> WalkEnded.END_OF_PAGE;
            case NO_STOPS -> WalkEnded.NO_STOPS;
            case STOP_LIMIT -> WalkEnded.STOP_LIMIT;
            case TIME_LIMIT -> WalkEnded.TIME_LIMIT;
            case TRAPPED -> WalkEnded.TRAPPED;
        };
    }
}
