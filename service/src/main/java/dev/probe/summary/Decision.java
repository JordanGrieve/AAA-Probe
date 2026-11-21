package dev.probe.summary;

import java.util.Arrays;
import java.util.Optional;

/**
 * One person's decision about one finding on one page, from {@code probe-decisions.json}
 * ({@code schema/decisions.schema.json}). Probe never makes these: it only applies them.
 *
 * @param page the page as it was scanned: the report's {@code target.requestedUrl}
 * @param key the finding's {@link FindingKey#key key}
 * @param fingerprint the finding's {@link FindingKey#fingerprint fingerprint} when the decision
 *     was made; a decision only applies while the finding still has it
 * @param kind what the person decided
 * @param note why, in their words; never empty
 * @param by who decided, as they wrote it; null when not given
 * @param date the day, YYYY-MM-DD
 */
public record Decision(String page, String key, String fingerprint, Kind kind, String note, String by, String date) {

    public enum Kind {
        /** A needs-a-human item the person judged to meet the criterion. */
        MEETS("meets", "meets"),
        /** A needs-a-human item the person judged not to meet it. */
        DOES_NOT_MEET("does-not-meet", "doesn't meet"),
        /** The criterion doesn't apply to this element. Dismisses a failure. */
        NOT_APPLICABLE("not-applicable", "not applicable"),
        /** The measurement is wrong for this element. Dismisses a failure. */
        FALSE_POSITIVE("false-positive", "false positive");

        private final String jsonName;
        private final String words;

        Kind(String jsonName, String words) {
            this.jsonName = jsonName;
            this.words = words;
        }

        /** The name in the file, such as "does-not-meet". */
        public String jsonName() {
            return jsonName;
        }

        /** How the summary says it. */
        String words() {
            return words;
        }

        /** Whether a failed finding with this decision stops counting towards failing the job. */
        public boolean dismissesFailure() {
            return this == NOT_APPLICABLE || this == FALSE_POSITIVE;
        }

        static Optional<Kind> parse(String jsonName) {
            return Arrays.stream(values()).filter(k -> k.jsonName.equals(jsonName)).findFirst();
        }
    }
}
