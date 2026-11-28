package dev.probe.audit;

import dev.probe.audit.AuditReport.About;
import dev.probe.audit.AuditReport.Owner;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * What each rule Probe reports means, from {@code content/rules.json} at the repository root
 * (packaged into the jar under {@code content/}). One entry per rule: Probe's contrast probe,
 * its keyboard and voice rules, and every axe-core rule Probe runs; {@code RuleContentTest} fails if axe runs a rule with no
 * entry. The engine copies an entry into each finding as {@link About}, so a report explains
 * itself without this file.
 */
public final class RuleContent {

    /** The rule id of Probe's own contrast probe, which measures text against its ground. */
    public static final String CONTRAST_RULE = "text-contrast";

    static final String FILE = "content/rules.json";

    /**
     * One rule as written in the file.
     *
     * @param probe which probe reports it: "contrast", "axe", "keyboard", "voice", "reflow", "structure" or "alt"
     */
    record Entry(String id, String probe, List<String> criteria, String summary, String affects, List<Owner> owners) {

        About about() {
            return new About(id, summary, affects, owners, criteria);
        }
    }

    /** The file's shape: a description for people editing it, then the rules. */
    record RulesFile(String description, List<Entry> rules) {}

    private static final Map<String, Entry> BY_ID = load();

    private RuleContent() {}

    /**
     * The explanation for this rule.
     *
     * @throws IllegalArgumentException for a rule with no entry. With the pinned axe-core that
     *     cannot happen ({@code RuleContentTest}); a new axe version needs its rules written up
     *     before it ships
     */
    public static About about(String rule) {
        Entry entry = BY_ID.get(rule);
        if (entry == null) {
            throw new IllegalArgumentException("No entry in " + FILE + " for rule " + rule);
        }
        return entry.about();
    }

    /** Which probe reports this rule: "contrast", "axe", "keyboard", "voice", "reflow", "structure" or "alt". */
    static String probe(String rule) {
        Entry entry = BY_ID.get(rule);
        if (entry == null) {
            throw new IllegalArgumentException("No entry in " + FILE + " for rule " + rule);
        }
        return entry.probe();
    }

    /** Every entry, in file order. */
    static List<Entry> entries() {
        return List.copyOf(BY_ID.values());
    }

    static RulesFile read(InputStream in) {
        // Unknown fields fail, so a misspelt key in the file is an error rather than a silent null.
        JsonMapper json = JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
        return json.readValue(in, RulesFile.class);
    }

    private static Map<String, Entry> load() {
        try (InputStream in = RuleContent.class.getClassLoader().getResourceAsStream(FILE)) {
            if (in == null) {
                throw new IllegalStateException("Rule content missing from the classpath: " + FILE);
            }
            Map<String, Entry> byId = new LinkedHashMap<>();
            for (Entry entry : read(in).rules()) {
                if (byId.put(entry.id(), entry) != null) {
                    throw new IllegalStateException("Rule " + entry.id() + " appears twice in " + FILE);
                }
            }
            return byId;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
