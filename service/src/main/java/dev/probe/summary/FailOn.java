package dev.probe.summary;

import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.RuleFinding;
import java.util.Locale;
import java.util.Optional;

/**
 * Which failed findings make a CI job fail. Every failed finding is still reported; this only
 * decides the exit code. "Needs a human" and "not tested" never fail a job: nothing was
 * measured to fail.
 */
public enum FailOn {
    /** Anything that misses AAA (1.4.6), which includes everything that misses AA (1.4.3). */
    AAA,
    /** Only text that misses AA (1.4.3). */
    AA,
    /** Report only. */
    NEVER;

    static final String AA_CRITERION = "1.4.3";

    public boolean fails(ContrastFinding finding) {
        return switch (this) {
            case AAA -> !finding.criteria().isEmpty();
            case AA -> finding.criteria().contains(AA_CRITERION);
            case NEVER -> false;
        };
    }

    /**
     * An axe-core finding fails the job by its rule's WCAG level. AAA fails on every WCAG rule
     * (a rule with no level tag counts too, to err towards reporting); AA on A and AA rules.
     */
    public boolean fails(RuleFinding finding) {
        return switch (this) {
            case AAA -> true;
            case AA -> "A".equals(finding.level()) || "AA".equals(finding.level());
            case NEVER -> false;
        };
    }

    /** "AAA", "aa", "never" and so on; empty for anything else. */
    public static Optional<FailOn> parse(String value) {
        try {
            return Optional.of(FailOn.valueOf(value.strip().toUpperCase(Locale.ROOT)));
        } catch (IllegalArgumentException e) {
            // Empty: the caller names the values allowed and stops, rather than guess a level.
            return Optional.empty();
        }
    }

    /** How the summary names this setting. */
    String describe() {
        return switch (this) {
            case AAA -> "AAA (WCAG 1.4.6, which includes 1.4.3)";
            case AA -> "AA (WCAG 1.4.3)";
            case NEVER -> "never (report only)";
        };
    }
}
