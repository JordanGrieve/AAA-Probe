package dev.probe.audit;

import com.fasterxml.jackson.annotation.JsonProperty;
import dev.probe.browser.PageSettler;
import dev.probe.probes.contrast.Caution;
import dev.probe.probes.contrast.Exemption;
import dev.probe.probes.contrast.InkReport;
import dev.probe.probes.contrast.SkipReason;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * The result of one audit, as the CLI prints it (JSON). Findings fall into the three states
 * the brief defines, plus exempt text that WCAG does not require to meet the ratio:
 * <ul>
 *   <li>failed: measured, and the measurement misses a level; comes with computed fixes</li>
 *   <li>needsHuman: measured, but a person must judge (gradient or image ground, opacity groups)</li>
 *   <li>notTested: not measured, each with its reason</li>
 * </ul>
 * Ratios are unrounded. Anything displaying them must round down, never up.
 *
 * <p>The top-level lists are Probe's contrast probe. {@code axe} holds the other WCAG rules,
 * checked by axe-core, in the same two states (failed, needs a human); it is null when axe did
 * not run. {@code interaction} holds Probe's keyboard walk and voice control checks, in the same
 * two states, with the order Tab took; it is null when they did not run.
 *
 * <p>{@code schema/report.schema.json} at the repository root describes this JSON exactly, and
 * {@code ReportSchemaTest} checks real reports against it. Change both together.
 *
 * <p>{@code fixGroups} is "what to fix first": the failures above, grouped so that one change
 * clears each group, ranked. It adds no findings; every member is also in {@code failed},
 * {@code axe.failed} or {@code interaction.failed}.
 *
 * <p>{@code evidence} names the screenshot written next to the report ({@code --screenshot}),
 * and each contrast and axe finding then carries its element's {@code box} on that image. Both
 * are null when no screenshot was asked for.
 *
 * <p>Every finding and fix group carries {@code about}: what its rule means in plain words, who
 * it affects and who usually fixes it, copied from {@code content/rules.json} so the report
 * stands alone. It explains the problem; it is never a fix.
 *
 * @param schemaVersion the version of the report's shape, {@link #SCHEMA_VERSION}. A change that
 *     would break a reader (a field renamed, removed or retyped) raises it, so a reader built for
 *     an older shape can say so instead of showing something wrong
 * @param coverage every WCAG 2.2 criterion at the levels audited, with how far automation
 *     reached it on this page and which rules ran for it. The honest answer to "is that
 *     everything?": most criteria need a person. Null only in a report written before coverage
 *     existed
 */
public record AuditReport(
        int schemaVersion,
        String notice,
        Tool tool,
        Target target,
        Conditions conditions,
        Summary summary,
        List<ContrastFinding> failed,
        List<HumanReview> needsHuman,
        List<ContrastFinding> exempt,
        List<NotTested> notTested,
        List<Limitation> limitations,
        Axe axe,
        Interaction interaction,
        Reflow reflow,
        Structure structure,
        Images images,
        List<FixGroup> fixGroups,
        Evidence evidence,
        Coverage coverage) {

    /**
     * The report shape this engine writes. Must equal {@code schemaVersion} in the schema file.
     * 2 added {@code interaction} and the {@code interaction-rule} fix group, and renamed a fix
     * group's {@code axeRule} to {@code rule}. 3 added {@code reflow}. 4 added {@code structure}. 5 added {@code images}.
     */
    public static final int SCHEMA_VERSION = 5;

    /** The same report with the alt text alerts added. */
    public AuditReport withImages(Images results) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axe, interaction, reflow, structure, results, fixGroups, evidence, coverage);
    }

    /** The same report with the page structure check's results added. */
    public AuditReport withStructure(Structure results) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axe, interaction, reflow, results, images, fixGroups, evidence, coverage);
    }

    /** The same report with the reflow check's results added. */
    public AuditReport withReflow(Reflow results) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axe, interaction, results, structure, images, fixGroups, evidence, coverage);
    }

    /** The same report with the keyboard walk's and voice control checks' results added. */
    public AuditReport withInteraction(Interaction results) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axe, results, reflow, structure, images, fixGroups, evidence, coverage);
    }

    /** The same report with axe-core's results added. */
    public AuditReport withAxe(Axe axeResults) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axeResults, interaction, reflow, structure, images, fixGroups, evidence, coverage);
    }

    /** The same report with this coverage in place of its own. */
    public AuditReport withCoverage(Coverage newCoverage) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axe, interaction, reflow, structure, images, fixGroups, evidence, newCoverage);
    }

    /**
     * What a rule means, in plain words, copied from {@code content/rules.json} into each
     * finding so the report stands alone. An explanation of the problem, never a fix.
     *
     * @param rule the rule's id: {@code text-contrast} for Probe's contrast probe, otherwise
     *     axe-core's rule id
     * @param summary one plain sentence saying what is wrong, without WCAG jargon
     * @param affects who it affects, concretely, such as "people using screen readers"
     * @param owners who usually makes the change: design, development and/or content
     * @param criteria the WCAG success criteria the rule checks
     */
    public record About(String rule, String summary, String affects, List<Owner> owners, List<String> criteria) {}

    /** Who usually makes the change a finding needs. */
    public enum Owner {
        @JsonProperty("design") DESIGN,
        @JsonProperty("development") DEVELOPMENT,
        @JsonProperty("content") CONTENT
    }

    /**
     * Every WCAG 2.2 success criterion at the levels audited, and how far automation reached it.
     *
     * @param levels the WCAG levels audited: Probe always audits A, AA and AAA
     * @param criteria one entry per criterion, in WCAG order
     */
    public record Coverage(List<String> levels, List<CriterionCoverage> criteria) {}

    /**
     * One success criterion.
     *
     * @param criterion its number, such as 1.4.3
     * @param name its short name, such as "Contrast (Minimum)"
     * @param level A, AA or AAA
     * @param status how far automation reached it on this page. A criterion whose rules did not
     *     run (axe failed to run, say) is not-checked whatever the map says
     * @param note what a person still needs to check
     * @param rules the rules that ran for it on this page; empty when none did
     * @param failed findings in {@code failed}, {@code axe.failed} and {@code interaction.failed} against it
     * @param needsHuman findings in {@code needsHuman}, {@code axe.needsHuman} and
     *     {@code interaction.needsHuman} against it
     */
    public record CriterionCoverage(String criterion, String name, String level, CoverageStatus status, String note,
            List<CheckedBy> rules, int failed, int needsHuman) {}

    /**
     * @param probe "contrast", "keyboard" or "voice" (Probe's own) or "axe"
     * @param rule the rule id, as in {@link About#rule()}
     */
    public record CheckedBy(String probe, String rule) {}

    public enum CoverageStatus {
        /** Automation covers most of what the criterion asks; a person still checks what the note says. */
        @JsonProperty("checked") CHECKED,
        /** Automation finds some failures, but a person must still test the criterion. */
        @JsonProperty("partly-checked") PARTLY_CHECKED,
        /** No automated check: only a person can test it. */
        @JsonProperty("not-checked") NOT_CHECKED,
        /** Removed from WCAG 2.2 (4.1.1 Parsing), so there is nothing to check. */
        @JsonProperty("obsolete") OBSOLETE
    }

    /** The same report with these fix groups in place of its own. */
    public AuditReport withFixGroups(List<FixGroup> groups) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axe, interaction, reflow, structure, images, groups, evidence, coverage);
    }

    /**
     * The same report naming its screenshot, with each finding's box on it.
     *
     * @param boxes by selector; a selector missing from the map, or mapped to null, gets no box
     */
    public AuditReport withEvidence(Evidence screenshot, Map<String, Box> boxes) {
        Axe boxedAxe = axe == null ? null : new Axe(axe.version(), axe.rulesRun(), axe.framesNotChecked(),
                axe.failed().stream().map(f -> f.withBox(boxes.get(f.selector()))).toList(),
                axe.needsHuman().stream().map(f -> f.withBox(boxes.get(f.selector()))).toList());
        Interaction boxedInteraction = interaction == null ? null : interaction.withBoxes(boxes);
        Structure boxedStructure = structure == null ? null : structure.withBoxes(boxes);
        Images boxedImages = images == null ? null
                : new Images(images.rulesRun(), images.imagesChecked(),
                        images.needsHuman().stream().map(f -> f.withBox(boxes.get(f.selector()))).toList());
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary,
                failed.stream().map(f -> f.withBox(boxes.get(f.selector()))).toList(),
                needsHuman.stream().map(h -> h.withBox(boxes.get(h.selector()))).toList(),
                exempt.stream().map(f -> f.withBox(boxes.get(f.selector()))).toList(),
                notTested, limitations, boxedAxe, boxedInteraction, reflow, boxedStructure, boxedImages, fixGroups, screenshot, coverage);
    }

    /**
     * The screenshot taken after measuring, saved next to the report. One image for every
     * finding: a viewer draws each finding's {@link Box} on it and crops around it.
     *
     * @param file the image's file name only, no folder, so the report still finds it after the
     *     two are moved together
     * @param width image width in CSS pixels (one image pixel per CSS pixel)
     * @param height image height in CSS pixels
     * @param clipped true when the page was taller than the cap (about 15,000px) and only its
     *     top was saved; findings below the cut have no box
     */
    public record Evidence(String file, int width, int height, boolean clipped) {}

    /**
     * Where a finding's element sits on the evidence screenshot: its border box in CSS pixels
     * from the top-left of the page, scrolled to the top. Null when there is no screenshot, or
     * the element can't be drawn on it (inside a frame or shadow root, zero size, gone, or below
     * a clipped screenshot).
     */
    public record Box(double x, double y, double width, double height) {}

    /** The same report, stating that the page was settled before it was measured, and how. */
    public AuditReport withSettled(PageSettler.Settled settled) {
        Conditions c = conditions;
        Conditions settledConditions = new Conditions(c.browser(), c.viewportWidth(), c.viewportHeight(),
                c.colorScheme(), c.colorSchemeTookEffect(), settled.waitedFor(), c.screenshots(),
                new Settled(settled.scrollSteps(), settled.reachedBottom(), settled.animationsStillRunning(),
                        settled.endlessAnimationsPaused()));
        return new AuditReport(schemaVersion, notice, tool, target, settledConditions, summary, failed, needsHuman, exempt,
                notTested, limitations, axe, interaction, reflow, structure, images, fixGroups, evidence, coverage);
    }

    /**
     * Failures that one change clears together. Ranked: level A before AA before AAA, then by
     * how many failures the change clears (most first), then contrast before axe rules before
     * Probe's keyboard and voice rules, then the order the first member appears in its list.
     * There is no score.
     *
     * <p>Contrast groups are failing text with the same ink (exact colour and alpha) that misses
     * the same lowest level. Text that misses AA is in an AA group, whose colours meet AA and
     * AAA; text that misses only AAA is in an AAA group. So one ink can have two groups.
     * Needs-a-human and exempt text is never grouped.
     *
     * @param id stable within a report and across scans of the same page: kind, then the ink
     *     (contrast) or rule (axe, keyboard and voice), then the level, e.g.
     *     {@code contrast-9397ab-aaa}, {@code axe-rule-image-alt}, {@code interaction-rule-focus-visible}
     * @param level the lowest WCAG level every member misses: "A", "AA" or "AAA" (null only for
     *     an axe rule that carries no level tag)
     * @param criteria the WCAG success criteria the members miss
     * @param count how many failures the group holds (and a working shared change clears)
     * @param selectors each member's selector, in list order
     * @param findings each member's index in {@code failed} (contrast), {@code axe.failed}
     *     (axe-rule) or {@code interaction.failed} (interaction-rule)
     * @param contrast the shared colour and the grounds it was checked on; null for rule groups
     * @param rule the rule, as axe-core or Probe describes it; null for contrast groups
     * @param about what the group's rule means, who it affects and who usually fixes it
     */
    public record FixGroup(String id, FixGroupKind kind, String level, List<String> criteria, int count,
            List<String> selectors, List<Integer> findings, ContrastGroup contrast, RuleGroup rule, About about) {}

    public enum FixGroupKind {
        @JsonProperty("contrast") CONTRAST,
        @JsonProperty("axe-rule") AXE_RULE,
        /** One of Probe's keyboard or voice control rules. */
        @JsonProperty("interaction-rule") INTERACTION_RULE,
        /** WCAG Checker's reflow rule. */
        @JsonProperty("reflow-rule") REFLOW_RULE
    }

    /**
     * @param ink the colour every member is painted in now, as in {@link ContrastFinding#ink()}
     * @param grounds the distinct worst grounds behind the members, in list order
     * @param fixes one colour per level that meets it against every member at once, applied to
     *     all of them together and measured again in the page. An AA group has an AA and an AAA
     *     colour; an AAA group only an AAA colour
     * @param unavailableFixes levels with no shared colour, and why. Each member's own fix in
     *     {@code failed} still applies
     */
    public record ContrastGroup(String ink, List<String> grounds, List<GroupFix> fixes,
            List<GroupUnavailableFix> unavailableFixes) {}

    /**
     * @param level "AA" or "AAA"
     * @param colour the one colour to use in place of the ink, #rrggbb
     * @param measuredWorstRatio the lowest ratio measured across the members with the colour
     *     applied to all of them; each member reached its own required ratio
     */
    public record GroupFix(String level, String colour, double measuredWorstRatio) {}

    public record GroupUnavailableFix(String level, GroupUnavailableReason reason) {}

    public enum GroupUnavailableReason {
        /** At least one member can't reach the level with any text colour at its opacity. */
        @JsonProperty("unreachable-by-colour") UNREACHABLE_BY_COLOUR,
        /**
         * Each member has a colour, but no one colour meets every ground: typically grounds on
         * both sides of the ink, some lighter and some darker.
         */
        @JsonProperty("no-single-colour") NO_SINGLE_COLOUR,
        /** The shared colour did not reach the level on every member when measured in the page. */
        @JsonProperty("failed-verification") FAILED_VERIFICATION
    }

    /**
     * One rule: an axe-core rule, or one of Probe's keyboard and voice rules. No fix is
     * computed: the description says what the rule asks, and is guidance, not a computed fix.
     *
     * @param description the rule's one-line description (axe-core's own, for its rules)
     * @param helpUrl a page about the rule: axe-core's, or W3C's Understanding page for the
     *     criterion Probe's rule checks
     */
    public record RuleGroup(String rule, String description, String helpUrl) {}

    /**
     * What axe-core found, one entry per element per rule.
     *
     * @param version the axe-core version, recorded per audit (HANDOFF §8): results can change
     *     between versions
     * @param rulesRun how many rules ran, whatever their outcome
     * @param framesNotChecked frames axe could not reach, so their content was not checked
     * @param failed elements that fail a rule (axe "violations")
     * @param needsHuman elements axe could not decide (axe "incomplete")
     */
    public record Axe(String version, int rulesRun, int framesNotChecked, List<RuleFinding> failed,
            List<RuleFinding> needsHuman) {}

    /**
     * Probe's keyboard walk and voice control checks: Tab pressed through the page from the top,
     * each stop photographed with focus and without, and form fields' labels read against their
     * accessible names. Not a screen reader or voice control run: what they rely on, measured.
     *
     * @param rulesRun the rules that ran, in a fixed order: each one's findings are below
     * @param keyboard the order Tab took and how the walk ended
     * @param failed elements that fail a rule
     * @param needsHuman elements a person must judge
     */
    public record Interaction(List<String> rulesRun, Keyboard keyboard, List<RuleFinding> failed,
            List<RuleFinding> needsHuman) {

        Interaction withBoxes(Map<String, Box> boxes) {
            return new Interaction(rulesRun,
                    new Keyboard(keyboard.ended(), keyboard.stopLimit(), keyboard.framesEntered(),
                            keyboard.tabOrder().stream().map(s -> s.withBox(boxes.get(s.selector()))).toList()),
                    failed.stream().map(f -> f.withBox(boxes.get(f.selector()))).toList(),
                    needsHuman.stream().map(f -> f.withBox(boxes.get(f.selector()))).toList());
        }
    }

    /**
     * The reflow check (WCAG 1.4.10): the page laid out again {@code width} CSS pixels wide, the
     * width of a 1280 pixel window zoomed to 400%, and what then passes the window's right edge.
     *
     * @param rulesRun the rules that ran: {@code reflow}
     * @param width the window's width inside, in CSS pixels
     * @param pageWidth how wide the page was at that width; more than {@code width} when it
     *     scrolls sideways or cuts something off
     * @param cutOff the page hides what passes the edge instead of letting it scroll there
     * @param limited the check listed as many elements as it lists, so there may be more
     * @param failed elements that push the page sideways, or are cut off at the edge
     * @param needsHuman content WCAG allows to need two dimensions (a table, code, a map), or a
     *     page that scrolls sideways for no element WCAG Checker could find
     * @param evidence the screenshot taken at that width, or null when none was taken. The
     *     findings' boxes are on this image, not on the report's main screenshot
     */
    public record Reflow(List<String> rulesRun, int width, int pageWidth, boolean cutOff, boolean limited,
            List<RuleFinding> failed, List<RuleFinding> needsHuman, Evidence evidence) {}

    /**
     * The page structure check: the headings and landmarks the page gives assistive technology,
     * from Chromium's accessibility tree, and what a person should look at in them.
     *
     * @param rulesRun the rules that ran, in a fixed order
     * @param headings the headings shown, in document order: the page's outline
     * @param landmarks the landmark regions, in document order
     * @param outsideLimited the list of content outside every landmark stopped at its limit (10)
     * @param needsHuman what a person must judge: skipped levels, empty headings, no level 1
     *     heading or several, no main landmark, content outside every landmark. Never failed:
     *     WCAG doesn't require a particular structure
     */
    public record Structure(List<String> rulesRun, List<Heading> headings, List<Landmark> landmarks,
            boolean outsideLimited, List<RuleFinding> needsHuman) {

        Structure withBoxes(Map<String, Box> boxes) {
            return new Structure(rulesRun,
                    headings.stream().map(h -> new Heading(h.level(), h.text(), h.selector(), h.html(), boxes.get(h.selector()))).toList(),
                    landmarks.stream().map(l -> new Landmark(l.role(), l.name(), l.selector(), l.html(), boxes.get(l.selector()))).toList(),
                    outsideLimited,
                    needsHuman.stream().map(f -> f.withBox(boxes.get(f.selector()))).toList());
        }
    }

    /**
     * The alt text alerts (WCAG 1.1.1): alt text that is there but may not say what the picture
     * shows, for a person to look at.
     *
     * @param rulesRun the rules that ran, in a fixed order
     * @param imagesChecked how many pictures shown on the page were read
     * @param needsHuman alt text that looks like a file name or placeholder, is very long, repeats
     *     the text beside it, or is empty on a large picture. Never failed: whether alt text is
     *     right depends on the picture
     */
    public record Images(List<String> rulesRun, int imagesChecked, List<RuleFinding> needsHuman) {}

    /**
     * One heading in the page's outline.
     *
     * @param level 1 to 6, from the tag or aria-level
     * @param text its accessible name: what a screen reader reads; empty for a heading with none
     * @param box where it is on the evidence screenshot, or null
     */
    public record Heading(int level, String text, String selector, String html, Box box) {}

    /**
     * One landmark region.
     *
     * @param role its ARIA role: banner, navigation, main, complementary, contentinfo, search,
     *     form or region
     * @param name its accessible name, or empty
     * @param box where it is on the evidence screenshot, or null
     */
    public record Landmark(String role, String name, String selector, String html, Box box) {}

    /**
     * @param ended why the walk stopped
     * @param stopLimit the most stops one walk checks
     * @param framesEntered frames Tab went into; what is inside them was not checked
     * @param tabOrder every element Tab reached, in order, each once
     */
    public record Keyboard(WalkEnded ended, int stopLimit, int framesEntered, List<TabStop> tabOrder) {}

    public enum WalkEnded {
        /** Tab went past the last stop, so every stop was reached. */
        @JsonProperty("end-of-page") END_OF_PAGE,
        /** Tab reached nothing. */
        @JsonProperty("no-stops") NO_STOPS,
        /** The stop limit was reached; the rest of the page was not walked. */
        @JsonProperty("stop-limit") STOP_LIMIT,
        /** The walk ran out of time; the rest of the page was not walked. */
        @JsonProperty("time-limit") TIME_LIMIT,
        /** Focus was trapped (see the keyboard-trap finding); the rest of the page was not reached. */
        @JsonProperty("trapped") TRAPPED
    }

    /**
     * One element Tab reached.
     *
     * @param index its place in tab order, from 1
     * @param name its accessible name, from Chromium's accessibility tree ("" when it has none)
     * @param role its role, from the same tree ("" when it has none)
     * @param frame whether it is a frame Tab went into; the stops inside it are not listed
     * @param box where it sits on the evidence screenshot; null without one
     */
    public record TabStop(int index, String selector, String html, String name, String role, boolean frame, Box box) {

        public TabStop withBox(Box newBox) {
            return new TabStop(index, selector, html, name, role, frame, newBox);
        }
    }

    /**
     * One element and one rule: an axe-core rule, or one of Probe's keyboard and voice rules.
     * There is no computed fix: the rule describes the problem, and Probe does not compute fixes
     * for these rules.
     *
     * @param probe "axe", "keyboard" or "voice"
     * @param rule axe-core's rule id, or Probe's, such as focus-visible
     * @param criteria WCAG success criteria the rule checks, such as 1.1.1
     * @param level the WCAG level of the rule: A, AA or AAA
     * @param impact axe's own severity: minor, moderate, serious or critical (may be null; always
     *     null for Probe's rules)
     * @param description the rule's one-line description (axe-core's own, for its rules)
     * @param helpUrl a page about the rule: axe-core's, or W3C's Understanding page
     * @param html the start of the element's markup, for reading only
     * @param messages what was found, one line per check: axe-core's words, or what Probe measured
     * @param box where the element sits on the evidence screenshot; null without one, or for an
     *     element inside a frame or shadow root
     * @param about what the rule means in Probe's words, who it affects and who usually fixes it
     */
    public record RuleFinding(String probe, String rule, List<String> criteria, String level, String impact,
            String description, String helpUrl, String selector, String html, List<String> messages, Box box,
            About about) {

        public RuleFinding withBox(Box newBox) {
            return new RuleFinding(probe, rule, criteria, level, impact, description, helpUrl, selector, html, messages,
                    newBox, about);
        }
    }

    public record Tool(String name, String version) {}

    public record Target(String requestedUrl, String finalUrl, String title, Instant scannedAt) {}

    /**
     * What the measurement depended on. The report states these so results can be reproduced.
     *
     * @param colorScheme the scheme requested before first paint: "light" or "dark"
     * @param colorSchemeTookEffect whether the page itself saw that scheme, read back with
     *     {@code matchMedia('(prefers-color-scheme: ...)')} after it loaded
     * @param waitedFor what happened between loading the page and measuring it, in words
     * @param settled what settling the page did (scrolling, animations); null when the page
     *     was measured straight after loading
     */
    public record Conditions(
            String browser,
            int viewportWidth,
            int viewportHeight,
            String colorScheme,
            boolean colorSchemeTookEffect,
            String waitedFor,
            int screenshots,
            Settled settled) {}

    /**
     * What settling the page did before it was measured. A copy of the browser package's record,
     * so code that reads reports (the summary) needs nothing from the browser package.
     *
     * @param scrollSteps screens scrolled down before returning to the top
     * @param reachedBottom false when the step limit stopped the scroll first, so reveals
     *     further down may not have run
     * @param animationsStillRunning animations and transitions with an end that had not
     *     finished when the wait ran out; text they move or fade may be measured part-way
     * @param endlessAnimationsPaused animations that never end, paused where they were
     */
    public record Settled(
            int scrollSteps, boolean reachedBottom, int animationsStillRunning, int endlessAnimationsPaused) {}

    /**
     * Parts of the page the contrast probe could not look inside, and how many. A copy of the
     * probe's record, for the same reason as {@link Settled}: the summary reads reports and must
     * not import a probe (PackageRulesTest).
     */
    public record Limitation(LimitationKind kind, int count) {

        static List<Limitation> from(List<InkReport.Limitation> limitations) {
            return limitations.stream()
                    .map(l -> new Limitation(LimitationKind.of(l.kind()), l.count()))
                    .toList();
        }
    }

    /** The same names in the report as {@link InkReport.LimitationKind}. */
    public enum LimitationKind {
        @JsonProperty("shadow-root") SHADOW_ROOT,
        @JsonProperty("frame") FRAME;

        /**
         * A switch expression must name every constant, so a kind the probe adds without a copy
         * here stops the build rather than a scan.
         */
        static LimitationKind of(InkReport.LimitationKind kind) {
            return switch (kind) {
                case SHADOW_ROOT -> SHADOW_ROOT;
                case FRAME -> FRAME;
            };
        }
    }

    /** @param measuredWithoutFailure text measured with nothing to report against AA or AAA */
    public record Summary(int failed, int needsHuman, int exempt, int notTested, int measuredWithoutFailure) {}

    /**
     * @param criteria the WCAG success criteria missed: 1.4.3 (AA) and/or 1.4.6 (AAA)
     * @param ink the text colour as painted, #rrggbb or #rrggbbaa when translucent
     * @param ground the worst ground pixel behind the text
     * @param ratio ink against that ground
     * @param fixes colours that meet each missed level, re-measured in the page
     * @param unavailableFixes levels with no fix shown, and why
     * @param box where the element sits on the evidence screenshot; null without one
     * @param about what the contrast rule means, who it affects and who usually fixes it
     */
    public record ContrastFinding(
            String probe,
            List<String> criteria,
            String selector,
            String text,
            double fontSizePx,
            int fontWeight,
            boolean largeText,
            String ink,
            String ground,
            double ratio,
            double requiredAa,
            double requiredAaa,
            Exemption exemption,
            List<Fix> fixes,
            List<UnavailableFix> unavailableFixes,
            Box box,
            About about) {

        public ContrastFinding withBox(Box newBox) {
            return new ContrastFinding(probe, criteria, selector, text, fontSizePx, fontWeight, largeText, ink, ground,
                    ratio, requiredAa, requiredAaa, exemption, fixes, unavailableFixes, newBox, about);
        }
    }

    /**
     * @param level "AA" or "AAA"
     * @param css the declaration to copy, e.g. {@code color: #767676;}. It was verified applied
     *     directly to this element, ahead of every stylesheet rule, so it shows the colour works
     *     there; which rule in the site's own CSS should carry it is the author's call. A full
     *     rule using the generated selector is deliberately not offered: that selector can be
     *     weaker than the site's rules, and the rule would then not be what was verified.
     * @param measuredRatio the ratio measured again in the page with the fix applied
     */
    public record Fix(String level, String colour, String property, String css, double measuredRatio) {}

    public record UnavailableFix(String level, UnavailableReason reason) {}

    public enum UnavailableReason {
        /**
         * No text colour reaches the ratio against this ground at this opacity (for example white
         * on #cc0000 can never reach 7:1, and black only reaches 3.6:1). The ground or the
         * opacity has to change, not just the text colour.
         */
        @JsonProperty("unreachable-by-colour") UNREACHABLE_BY_COLOUR,
        /** The computed colour did not reach the ratio when measured in the page, so it is not shown. */
        @JsonProperty("failed-verification") FAILED_VERIFICATION
    }

    /**
     * @param box where the element sits on the evidence screenshot; null without one
     * @param about what the contrast rule means, who it affects and who usually fixes it
     */
    public record HumanReview(
            String probe,
            Caution reason,
            String selector,
            String text,
            String ink,
            String worstGround,
            double worstRatio,
            double bestRatio,
            double requiredAa,
            double requiredAaa,
            Box box,
            About about) {

        public HumanReview withBox(Box newBox) {
            return new HumanReview(probe, reason, selector, text, ink, worstGround, worstRatio, bestRatio, requiredAa,
                    requiredAaa, newBox, about);
        }
    }

    public record NotTested(String probe, String selector, String text, SkipReason reason) {}
}
