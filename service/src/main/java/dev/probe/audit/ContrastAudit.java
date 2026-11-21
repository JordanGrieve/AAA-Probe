package dev.probe.audit;

import com.microsoft.playwright.Page;
import dev.probe.audit.AuditReport.Conditions;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.Fix;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.NotTested;
import dev.probe.audit.AuditReport.Summary;
import dev.probe.audit.AuditReport.Target;
import dev.probe.audit.AuditReport.Tool;
import dev.probe.audit.AuditReport.UnavailableFix;
import dev.probe.audit.AuditReport.UnavailableReason;
import dev.probe.browser.PageLoader;
import dev.probe.fixes.ColourFix;
import dev.probe.fixes.ColourFix.Proposal;
import dev.probe.probes.contrast.Caution;
import dev.probe.probes.contrast.ContrastProbe;
import dev.probe.probes.contrast.ContrastReport;
import dev.probe.probes.contrast.ContrastReport.TextContrast;
import dev.probe.probes.contrast.InkReport.InkOverride;
import dev.probe.probes.contrast.InkReport.Rgba;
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
 * dropping any that does not hold up, before it is shown.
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
        List<NotTested> notTested = report.skipped().stream()
                .map(s -> new NotTested(PROBE, s.selector(), s.text(), s.reason()))
                .toList();

        String colorScheme = PageLoader.COLOR_SCHEME.name().toLowerCase(Locale.ROOT);
        return new AuditReport(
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
                        report.conditions().screenshots()),
                new Summary(failed.size(), needsHuman.size(), exempt.size(), notTested.size(), fine),
                failed,
                needsHuman,
                exempt,
                notTested,
                report.limitations());
    }

    /** Asks the page itself which scheme it sees, so the report does not just repeat the request. */
    private static boolean colorSchemeTookEffect(Page page, String scheme) {
        return Boolean.TRUE.equals(page.evaluate(
                "scheme => matchMedia('(prefers-color-scheme: ' + scheme + ')').matches", scheme));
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
                hex(text.ink()),
                hex(text.worstGround()),
                text.worstRatio(),
                text.aa().required(),
                text.aaa().required(),
                text.exemption(),
                fixes,
                unavailable);
    }

    private static HumanReview humanReview(TextContrast text, Caution reason) {
        return new HumanReview(
                PROBE,
                reason,
                text.selector(),
                text.text(),
                hex(text.ink()),
                hex(text.worstGround()),
                text.worstRatio(),
                text.bestRatio(),
                text.aa().required(),
                text.aaa().required());
    }

    /** #rrggbb, or #rrggbbaa when the colour is translucent. */
    static String hex(Rgba colour) {
        String rgb = String.format("#%06x", colour.rgb());
        if (colour.alpha() >= 1) {
            return rgb;
        }
        return rgb + String.format("%02x", (int) Math.round(colour.alpha() * 255));
    }

    /** The jar's version from its manifest; "dev" when running from source (tests, IDE). */
    private static String toolVersion() {
        String version = ContrastAudit.class.getPackage().getImplementationVersion();
        return version == null ? "dev" : version;
    }
}
