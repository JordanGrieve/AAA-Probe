package dev.probe.audit;

import com.microsoft.playwright.Page;
import dev.probe.audit.AuditReport.Axe;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.probes.axe.AxeProbe;
import dev.probe.probes.axe.AxeResults;
import dev.probe.probes.axe.AxeResults.AxeNode;
import dev.probe.probes.axe.AxeResults.AxeRule;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/** Runs axe-core and turns its results into report findings: one per element per rule. */
@Component
public class AxeAudit {

    private static final String PROBE = "axe";

    /** axe writes success criterion 1.4.10 as the tag wcag1410: principle, guideline, then the rest. */
    private static final Pattern CRITERION_TAG = Pattern.compile("wcag(\\d)(\\d)(\\d+)");

    /** axe's level tags, by WCAG version. */
    private static final Map<String, String> LEVEL_TAGS = Map.of(
            "wcag2a", "A", "wcag21a", "A", "wcag22a", "A",
            "wcag2aa", "AA", "wcag21aa", "AA", "wcag22aa", "AA",
            "wcag2aaa", "AAA", "wcag21aaa", "AAA", "wcag22aaa", "AAA");

    private final AxeProbe probe;

    public AxeAudit(AxeProbe probe) {
        this.probe = probe;
    }

    /**
     * What axe found on one page, and which rules ran.
     *
     * @param axe the report's axe section
     * @param rulesRun every rule that ran, whatever its outcome, mapped to the WCAG criteria its
     *     tags name, in the order axe returned them. The report's coverage is built from it
     */
    public record Run(Axe axe, Map<String, List<String>> rulesRun) {}

    public Run run(Page page) {
        AxeResults results = probe.run(page);
        Axe axe = new Axe(results.version(), results.rulesRun(), results.framesNotChecked(),
                findings(results.violations()), findings(results.incomplete()));
        Map<String, List<String>> rulesRun = new LinkedHashMap<>();
        results.ran().forEach(rule -> rulesRun.put(rule.id(), criteria(rule.tags())));
        return new Run(axe, rulesRun);
    }

    static List<RuleFinding> findings(List<AxeRule> rules) {
        List<RuleFinding> findings = new ArrayList<>();
        for (AxeRule rule : rules) {
            List<String> criteria = criteria(rule.tags());
            String level = level(rule.tags());
            for (AxeNode node : rule.nodes()) {
                findings.add(new RuleFinding(PROBE, rule.id(), criteria, level,
                        node.impact() != null ? node.impact() : rule.impact(),
                        rule.help(), helpUrl(rule), node.selector(), node.html(), node.messages(), null,
                        RuleContent.about(rule.id())));
            }
        }
        return findings;
    }

    /** The hosts a rule's help link may point to: Deque's (axe-core's own pages) and W3C's. */
    private static final Set<String> HELP_HOSTS = Set.of("dequeuniversity.com", "www.w3.org", "w3.org");

    /**
     * The rule's help link, which the viewer shows as a link. axe runs inside the scanned page,
     * which can put its own axe in its place, so the link is the page's to choose: it is kept
     * only if it is https to Deque's or W3C's site (no user name, no other port), and otherwise
     * becomes the rule's page on Deque's site for the axe Probe ships, which is what axe itself
     * gives. The rule's id is one of Probe's (RuleContent has an entry for it, or the audit fails).
     */
    static String helpUrl(AxeRule rule) {
        String given = rule.helpUrl();
        if (given != null) {
            try {
                URI url = new URI(given);
                if ("https".equalsIgnoreCase(url.getScheme()) && url.getHost() != null && url.getRawUserInfo() == null
                        && url.getPort() == -1 && HELP_HOSTS.contains(url.getHost().toLowerCase(Locale.ROOT))) {
                    return given;
                }
            } catch (URISyntaxException e) {
                // Not a link at all: replaced below.
            }
        }
        String version = AxeProbe.AXE_VERSION.substring(0, AxeProbe.AXE_VERSION.lastIndexOf('.'));
        return "https://dequeuniversity.com/rules/axe/" + version + "/"
                + URLEncoder.encode(rule.id(), StandardCharsets.UTF_8) + "?application=axeAPI";
    }

    /** wcag111 → 1.1.1, wcag1410 → 1.4.10. Level tags such as wcag2aa do not match. */
    static List<String> criteria(List<String> tags) {
        List<String> criteria = new ArrayList<>();
        for (String tag : tags) {
            Matcher m = CRITERION_TAG.matcher(tag);
            if (m.matches()) {
                criteria.add(m.group(1) + "." + m.group(2) + "." + m.group(3));
            }
        }
        return criteria;
    }

    /** The rule's WCAG level, or null if it carries no level tag (Probe only runs WCAG rules). */
    static String level(List<String> tags) {
        return tags.stream().map(LEVEL_TAGS::get).filter(l -> l != null).findFirst().orElse(null);
    }
}
