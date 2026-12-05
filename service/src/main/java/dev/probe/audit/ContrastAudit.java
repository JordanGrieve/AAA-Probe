package dev.probe.audit;

import com.microsoft.playwright.Page;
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
import dev.probe.audit.AuditReport.Limitation;
import dev.probe.audit.AuditReport.NotTested;
import dev.probe.audit.AuditReport.Summary;
import dev.probe.audit.AuditReport.Target;
import dev.probe.audit.AuditReport.Tool;
import dev.probe.audit.AuditReport.UnavailableFix;
import dev.probe.audit.AuditReport.UnavailableReason;
import dev.probe.browser.PageLoader;
import dev.probe.colour.Rgba;
import dev.probe.fixes.ColourFix;
import dev.probe.fixes.ColourFix.Proposal;
import dev.probe.fixes.ColourFix.Goal;
import dev.probe.probes.ProbeWorld;
import dev.probe.probes.contrast.Caution;
import dev.probe.probes.contrast.ContrastProbe;
import dev.probe.probes.contrast.ContrastReport;
import dev.probe.probes.contrast.ContrastReport.TextContrast;
import dev.probe.probes.contrast.InkReport.InkOverride;
import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import org.springframework.stereotype.Component;

/**
 * Runs the contrast probe on a loaded page and turns its measurements into a report:
 * sorts each piece of text into failed, needs a human, exempt or fine; computes the closest
 * passing colour for each failure; and re-measures every proposed colour in the real page,
 * dropping any that does not hold up, before it is shown. Then groups the failures by ink, so
 * one verified colour can clear a whole group (see {@link AuditReport.FixGroup}).
 */
@Component
public class ContrastAudit {

    static final String NOTICE = "An automated scan can't show a page is accessible. It shows what was measured.";
    private static final String PROBE = "contrast";

    /** Cautions that send a measurement to a person whatever its ratio. */
    private static final List<Caution> ALWAYS_HUMAN = List.of(Caution.OPACITY_GROUP_GROUND);

    private final ContrastProbe probe;

    public ContrastAudit(ContrastProbe probe) {
        this.probe = probe;
    }

    /** One WCAG level: its name, criterion, and how to read it off a measurement. */
    private record Level(String name, String criterion, Function<TextContrast, ContrastReport.Requirement> requirement) {}

    private static final Level AA = new Level("AA", "1.4.3", TextContrast::aa);
    private static final Level AAA = new Level("AAA", "1.4.6", TextContrast::aaa);
    private static final List<Level> LEVELS = List.of(AA, AAA);

    public AuditReport run(Page page, URI requestedUrl) {
        ContrastReport report = probe.measure(page);

        List<TextContrast> failing = new ArrayList<>();
        List<HumanReview> needsHuman = new ArrayList<>();
        List<ContrastFinding> exempt = new ArrayList<>();
        int fine = 0;

        for (TextContrast text : report.texts()) {
            boolean missesALevel = !text.aa().met() || !text.aaa().met();
            Caution humanReason = humanReason(text, missesALevel);
            if (missesALevel && text.exemption() != null) {
                exempt.add(finding(text, List.of(), List.of()));
            } else if (humanReason != null) {
                needsHuman.add(humanReview(text, humanReason));
            } else if (missesALevel) {
                failing.add(text);
            } else {
                fine++;
            }
        }

        // For each level: propose a colour per failing text, then verify all of them in one re-measure.
        Map<String, List<Fix>> fixes = new LinkedHashMap<>();
        Map<String, List<UnavailableFix>> unavailable = new LinkedHashMap<>();
        for (Level level : LEVELS) {
            proposeAndVerify(page, failing, level, fixes, unavailable);
        }

        List<ContrastFinding> failed = failing.stream()
                .map(text -> finding(
                        text,
                        fixes.getOrDefault(text.selector(), List.of()),
                        unavailable.getOrDefault(text.selector(), List.of())))
                .toList();
        List<FixGroup> fixGroups = FixGroups.ranked(fixGroups(page, failing, failed), List.of());
        List<NotTested> notTested = report.skipped().stream()
                .map(s -> new NotTested(PROBE, s.selector(), s.text(), s.reason()))
                .toList();

        String colorScheme = PageLoader.COLOR_SCHEME.name().toLowerCase(Locale.ROOT);
        return new AuditReport(
                AuditReport.SCHEMA_VERSION,
                NOTICE,
                new Tool("probe", toolVersion()),
                new Target(requestedUrl.toString(), page.url(), page.title(), Instant.now()),
                new Conditions(
                        "Chromium " + page.context().browser().version(),
                        report.conditions().viewportWidth(),
                        report.conditions().viewportHeight(),
                        colorScheme,
                        colorSchemeTookEffect(page, colorScheme),
                        PageLoader.WAITED_FOR,
                        report.conditions().screenshots(),
                        null), // PageAudit adds how the page was settled
                new Summary(failed.size(), needsHuman.size(), exempt.size(), notTested.size(), fine),
                failed,
                needsHuman,
                exempt,
                notTested,
                Limitation.from(report.limitations()),
                null, // PageAudit adds axe-core's results
                null, // PageAudit adds the keyboard and voice checks
                null, // and the reflow check
                null, // and the page structure check
                null, // and the alt text alerts
                fixGroups, // and ranks axe's rule groups in with these
                null, // and the evidence screenshot, when asked for
                null); // and the coverage, once axe's rules are known
    }

    /**
     * Asks the page itself which scheme it sees, so the report does not just repeat the request.
     * In Probe's own world, so the page's scripts can't answer for it.
     */
    private static boolean colorSchemeTookEffect(Page page, String scheme) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            return Boolean.TRUE.equals(world.evaluate(
                    "scheme => matchMedia('(prefers-color-scheme: ' + scheme + ')').matches", scheme));
        }
    }

    /** Why a person must judge this text, or null. Jordan's rule: opacity groups always go to a person. */
    private static Caution humanReason(TextContrast text, boolean missesALevel) {
        for (Caution caution : ALWAYS_HUMAN) {
            if (text.cautions().contains(caution)) {
                return caution;
            }
        }
        // A varying ground needs judgement only where the answer depends on which pixel you pick:
        // a level missed at the worst pixel but met at the best. Text that misses a level at every
        // pixel has failed it, whatever the ground does, and gets fixes like any other failure.
        if (missesALevel
                && text.cautions().contains(Caution.NON_UNIFORM_GROUND)
                && LEVELS.stream().anyMatch(level -> dependsOnThePixel(text, level))) {
            return Caution.NON_UNIFORM_GROUND;
        }
        return null;
    }

    /** Missed at the worst ground pixel, met at the best one. */
    private static boolean dependsOnThePixel(TextContrast text, Level level) {
        ContrastReport.Requirement requirement = level.requirement().apply(text);
        return !requirement.met() && text.bestRatio() >= requirement.required();
    }

    private void proposeAndVerify(
            Page page,
            List<TextContrast> failing,
            Level level,
            Map<String, List<Fix>> fixes,
            Map<String, List<UnavailableFix>> unavailable) {
        Map<String, Proposal> proposals = new LinkedHashMap<>();
        Map<String, TextContrast> bySelector = new LinkedHashMap<>();
        for (TextContrast text : failing) {
            if (level.requirement().apply(text).met()) {
                continue;
            }
            double required = level.requirement().apply(text).required();
            ColourFix.closestMeeting(text.ink().rgb(), text.opacity(), text.worstGround().rgb(), required)
                    .ifPresentOrElse(
                            proposal -> {
                                proposals.put(text.selector(), proposal);
                                bySelector.put(text.selector(), text);
                            },
                            () -> addTo(unavailable, text.selector(),
                                    new UnavailableFix(level.name(), UnavailableReason.UNREACHABLE_BY_COLOUR)));
        }
        if (proposals.isEmpty()) {
            return;
        }

        List<InkOverride> overrides = proposals.entrySet().stream()
                .map(e -> new InkOverride(e.getKey(), bySelector.get(e.getKey()).inkProperty(), e.getValue().hex()))
                .toList();
        ContrastReport remeasured = probe.measureWith(page, overrides);

        for (Map.Entry<String, Proposal> entry : proposals.entrySet()) {
            String selector = entry.getKey();
            TextContrast before = bySelector.get(selector);
            double required = level.requirement().apply(before).required();
            TextContrast after = remeasured.texts().stream()
                    .filter(t -> t.selector().equals(selector))
                    .findFirst()
                    .orElse(null);
            if (after != null && after.worstRatio() >= required) {
                String colour = entry.getValue().hex();
                // Exactly what was verified: the declaration, applied to this element.
                String css = before.inkProperty() + ": " + colour + ";";
                addTo(fixes, selector, new Fix(level.name(), colour, before.inkProperty(), css, after.worstRatio()));
            } else {
                addTo(unavailable, selector, new UnavailableFix(level.name(), UnavailableReason.FAILED_VERIFICATION));
            }
        }
    }

    /** Failing text with this ink (exact colour and alpha) whose lowest missed level is this one. */
    private record GroupKey(Rgba ink, Level lowest) {}

    /** One contrast group while its shared colours are found and verified. */
    private record PendingGroup(GroupKey key, List<Integer> members, Map<String, GroupFix> fixes,
            Map<String, GroupUnavailableReason> unavailable) {

        /** The levels this group gets a colour for: its lowest missed level and every one above. */
        List<Level> levels() {
            return LEVELS.subList(LEVELS.indexOf(key.lowest()), LEVELS.size());
        }
    }

    /** A group's computed colour for one level, waiting to be measured in the page. */
    private record SharedProposal(PendingGroup group, Proposal proposal) {}

    /**
     * Groups the failing text by ink and lowest missed level, then for each level finds one
     * colour that meets it on every member and verifies it in the page: every group's colour is
     * applied to all its members at once and the page is measured again, as for single fixes.
     * A group of one needs no second search or measurement: its colour is the same computation
     * as that text's own fix, which was verified above, so that result is reused.
     *
     * @param failed the findings built from {@code failing}, same order, carrying their verified fixes
     */
    private List<FixGroup> fixGroups(Page page, List<TextContrast> failing, List<ContrastFinding> failed) {
        Map<GroupKey, List<Integer>> byKey = new LinkedHashMap<>();
        for (int i = 0; i < failing.size(); i++) {
            TextContrast text = failing.get(i);
            Level lowest = text.aa().met() ? AAA : AA;
            byKey.computeIfAbsent(new GroupKey(text.ink(), lowest), k -> new ArrayList<>()).add(i);
        }
        List<PendingGroup> groups = byKey.entrySet().stream()
                .map(e -> new PendingGroup(e.getKey(), e.getValue(), new LinkedHashMap<>(), new LinkedHashMap<>()))
                .toList();

        for (Level level : LEVELS) {
            List<SharedProposal> proposals = new ArrayList<>();
            for (PendingGroup group : groups) {
                if (!group.levels().contains(level)) {
                    continue;
                }
                if (group.members().size() == 1) {
                    reuseOwnFix(group, level, failed.get(group.members().getFirst()));
                    continue;
                }
                List<Goal> goals = group.members().stream()
                        .map(i -> goal(failing.get(i), level))
                        .toList();
                int ink = group.key().ink().rgb();
                if (goals.stream().anyMatch(goal -> ColourFix.closestMeetingAll(ink, List.of(goal)).isEmpty())) {
                    group.unavailable().put(level.name(), GroupUnavailableReason.UNREACHABLE_BY_COLOUR);
                    continue;
                }
                ColourFix.closestMeetingAll(ink, goals).ifPresentOrElse(
                        proposal -> proposals.add(new SharedProposal(group, proposal)),
                        () -> group.unavailable().put(level.name(), GroupUnavailableReason.NO_SINGLE_COLOUR));
            }
            verifyShared(page, failing, level, proposals);
        }
        return groups.stream().map(group -> fixGroup(group, failing, failed)).toList();
    }

    /** Applies every group's colour to all its members at once, measures again, and keeps what held up. */
    private void verifyShared(Page page, List<TextContrast> failing, Level level, List<SharedProposal> proposals) {
        if (proposals.isEmpty()) {
            return;
        }
        List<InkOverride> overrides = new ArrayList<>();
        proposals.forEach(shared -> shared.group().members().forEach(i -> overrides.add(
                new InkOverride(failing.get(i).selector(), failing.get(i).inkProperty(), shared.proposal().hex()))));
        Map<String, TextContrast> after = new LinkedHashMap<>();
        probe.measureWith(page, overrides).texts().forEach(t -> after.putIfAbsent(t.selector(), t));

        for (SharedProposal shared : proposals) {
            PendingGroup group = shared.group();
            Proposal proposal = shared.proposal();
            double worst = Double.POSITIVE_INFINITY;
            boolean held = true;
            for (int i : group.members()) {
                TextContrast before = failing.get(i);
                TextContrast measured = after.get(before.selector());
                if (measured == null || measured.worstRatio() < level.requirement().apply(before).required()) {
                    held = false;
                    break;
                }
                worst = Math.min(worst, measured.worstRatio());
            }
            if (held) {
                group.fixes().put(level.name(), new GroupFix(level.name(), proposal.hex(), worst));
            } else {
                group.unavailable().put(level.name(), GroupUnavailableReason.FAILED_VERIFICATION);
            }
        }
    }

    /** A group of one: the text's own verified fix (or the reason it has none) is the group's. */
    private static void reuseOwnFix(PendingGroup group, Level level, ContrastFinding own) {
        own.fixes().stream()
                .filter(fix -> fix.level().equals(level.name()))
                .findFirst()
                .ifPresent(fix -> group.fixes().put(level.name(),
                        new GroupFix(level.name(), fix.colour(), fix.measuredRatio())));
        own.unavailableFixes().stream()
                .filter(u -> u.level().equals(level.name()))
                .findFirst()
                .ifPresent(u -> group.unavailable().put(level.name(), switch (u.reason()) {
                    case UNREACHABLE_BY_COLOUR -> GroupUnavailableReason.UNREACHABLE_BY_COLOUR;
                    case FAILED_VERIFICATION -> GroupUnavailableReason.FAILED_VERIFICATION;
                }));
    }

    private static Goal goal(TextContrast text, Level level) {
        return new Goal(text.worstGround().rgb(), text.opacity(), level.requirement().apply(text).required());
    }

    private static FixGroup fixGroup(PendingGroup group, List<TextContrast> failing, List<ContrastFinding> failed) {
        String ink = group.key().ink().hex();
        String lowest = group.key().lowest().name();
        List<String> grounds = group.members().stream().map(i -> failed.get(i).ground()).distinct().toList();
        List<GroupFix> fixes = group.levels().stream()
                .map(level -> group.fixes().get(level.name()))
                .filter(fix -> fix != null)
                .toList();
        List<GroupUnavailableFix> unavailableFixes = group.levels().stream()
                .filter(level -> group.unavailable().containsKey(level.name()))
                .map(level -> new GroupUnavailableFix(level.name(), group.unavailable().get(level.name())))
                .toList();
        return new FixGroup(
                FixGroups.contrastId(ink, lowest),
                FixGroupKind.CONTRAST,
                lowest,
                group.levels().stream().map(Level::criterion).toList(),
                group.members().size(),
                group.members().stream().map(i -> failing.get(i).selector()).toList(),
                List.copyOf(group.members()),
                new ContrastGroup(ink, grounds, fixes, unavailableFixes),
                null,
                RuleContent.about(RuleContent.CONTRAST_RULE));
    }

    private static <T> void addTo(Map<String, List<T>> map, String key, T value) {
        map.computeIfAbsent(key, k -> new ArrayList<>()).add(value);
    }

    private static ContrastFinding finding(TextContrast text, List<Fix> fixes, List<UnavailableFix> unavailable) {
        List<String> criteria = LEVELS.stream()
                .filter(level -> !level.requirement().apply(text).met())
                .map(Level::criterion)
                .toList();
        return new ContrastFinding(
                PROBE,
                criteria,
                text.selector(),
                text.text(),
                text.fontSizePx(),
                text.fontWeight(),
                text.largeText(),
                text.ink().hex(),
                text.worstGround().hex(),
                text.worstRatio(),
                text.aa().required(),
                text.aaa().required(),
                text.exemption(),
                fixes,
                unavailable,
                null, // PageAudit adds the box when a screenshot is taken
                RuleContent.about(RuleContent.CONTRAST_RULE));
    }

    private static HumanReview humanReview(TextContrast text, Caution reason) {
        return new HumanReview(
                PROBE,
                reason,
                text.selector(),
                text.text(),
                text.ink().hex(),
                text.worstGround().hex(),
                text.worstRatio(),
                text.bestRatio(),
                text.aa().required(),
                text.aaa().required(),
                null,
                RuleContent.about(RuleContent.CONTRAST_RULE));
    }

    /** The jar's version from its manifest; "dev" when running from source (tests, IDE). */
    private static String toolVersion() {
        String version = ContrastAudit.class.getPackage().getImplementationVersion();
        return version == null ? "dev" : version;
    }
}
