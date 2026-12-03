package dev.probe.summary;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads {@code probe-decisions.json}, checking it against {@code schema/decisions.schema.json}
 * by hand: the schema validator is a test dependency, and hand checks can say exactly what is
 * wrong and where ("decisions[3].note is empty"). It also checks what the schema can't: that a
 * date is a real day and that no page and key pair appears twice.
 *
 * <p>A file that fails any check is refused whole. Applying the decisions that happen to be
 * readable would let a typo quietly change what fails the job. {@code DecisionsFileTest} holds
 * this reader and the schema to the same examples ({@code schema/decisions-examples.json}),
 * and the viewer's reader ({@code web/src/lib/decisions.ts}) is held to them too.
 *
 * @param source the file as it was named, for the summary; null for {@link #NONE}
 * @param decisions every decision in the file, in file order
 */
public record DecisionsFile(String source, List<Decision> decisions) {

    /** No decisions file was given: every finding counts as it was found. */
    public static final DecisionsFile NONE = new DecisionsFile(null, List.of());

    public static final int VERSION = 1;
    private static final Set<String> TOP_LEVEL = Set.of("decisionsVersion", "decisions");
    private static final Set<String> FIELDS = Set.of("page", "key", "fingerprint", "decision", "note", "by", "date");
    private static final Pattern KEY = Pattern.compile("[^|]+\\|.+", Pattern.DOTALL);
    private static final Pattern DATE = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");

    /** Why a decisions file can't be used. The message names the file and the problem. */
    public static final class Invalid extends Exception {
        private static final long serialVersionUID = 1L;

        Invalid(String message) {
            super(message);
        }
    }

    /** Whether a file was read (it may still hold no decisions). */
    public boolean given() {
        return source != null;
    }

    public static DecisionsFile read(Path file, JsonMapper json) throws Invalid {
        String text;
        try {
            text = Files.readString(file, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new Invalid("Cannot read the decisions file " + file + ": " + e.getMessage());
        }
        return parse(text, file.toString(), json);
    }

    /** @param name the file's name, for messages */
    public static DecisionsFile parse(String text, String name, JsonMapper json) throws Invalid {
        JsonNode root;
        try {
            root = json.readTree(text);
        } catch (JacksonException e) {
            throw new Invalid(name + " isn't valid JSON: " + e.getOriginalMessage());
        }
        String where = "The decisions file " + name + ": ";
        if (root == null || !root.isObject()) {
            throw new Invalid(where + "it should be an object with decisionsVersion and decisions.");
        }
        for (String field : root.propertyNames()) {
            if (!TOP_LEVEL.contains(field)) {
                throw new Invalid(where + "unexpected field " + field + ". Only decisionsVersion and decisions belong at the top.");
            }
        }
        JsonNode version = root.get("decisionsVersion");
        if (version == null || !version.isIntegralNumber() || version.asInt() != VERSION) {
            throw new Invalid(where + "decisionsVersion should be " + VERSION + ", not " + describe(version)
                    + ". This Probe reads decisions file version " + VERSION + ".");
        }
        JsonNode list = root.get("decisions");
        if (list == null || !list.isArray()) {
            throw new Invalid(where + "decisions should be a list, not " + describe(list) + ".");
        }

        List<Decision> decisions = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < list.size(); i++) {
            Decision decision = decision(list.get(i), where + "decisions[" + i + "]");
            if (!seen.add(decision.page() + "\n" + decision.key())) {
                throw new Invalid(where + "decisions[" + i + "] is a second decision for " + decision.key() + " on "
                        + decision.page() + ". Keep one decision per finding per page.");
            }
            decisions.add(decision);
        }
        return new DecisionsFile(name, List.copyOf(decisions));
    }

    private static Decision decision(JsonNode node, String at) throws Invalid {
        if (!node.isObject()) {
            throw new Invalid(at + " should be an object, not " + describe(node) + ".");
        }
        for (String field : node.propertyNames()) {
            if (!FIELDS.contains(field)) {
                throw new Invalid(at + "." + field + " is not a field a decision has. It has page, key, fingerprint,"
                        + " decision, note, by and date.");
            }
        }
        String page = text(node, at, "page");
        if (page.isEmpty()) {
            throw new Invalid(at + ".page is empty. It should be the page's URL as it was scanned.");
        }
        String key = text(node, at, "key");
        if (!KEY.matcher(key).matches()) {
            throw new Invalid(at + ".key should look like <rule>|<selector>, not: " + key);
        }
        String fingerprint = text(node, at, "fingerprint");
        String kindName = text(node, at, "decision");
        Optional<Decision.Kind> kind = Decision.Kind.parse(kindName);
        if (kind.isEmpty()) {
            throw new Invalid(at + ".decision should be meets, does-not-meet, not-applicable or false-positive, not: "
                    + kindName);
        }
        String note = text(node, at, "note");
        if (note.isBlank()) {
            throw new Invalid(at + ".note is empty. Say why the decision was made.");
        }
        String by = null;
        if (node.has("by")) {
            by = text(node, at, "by");
        }
        String date = text(node, at, "date");
        if (!DATE.matcher(date).matches() || !realDay(date)) {
            throw new Invalid(at + ".date should be a day written YYYY-MM-DD, not: " + date);
        }
        return new Decision(page, key, fingerprint, kind.get(), note, by, date);
    }

    private static String text(JsonNode node, String at, String field) throws Invalid {
        JsonNode value = node.get(field);
        if (value == null) {
            throw new Invalid(at + "." + field + " is missing.");
        }
        if (!value.isString()) {
            throw new Invalid(at + "." + field + " should be text, not " + describe(value) + ".");
        }
        return value.asString();
    }

    private static boolean realDay(String date) {
        try {
            LocalDate.parse(date);
            return true;
        } catch (DateTimeParseException e) {
            // A day that doesn't exist (2026-02-30): false, and the caller refuses the file.
            return false;
        }
    }

    private static String describe(JsonNode node) {
        if (node == null) {
            return "missing";
        }
        String shown = node.toString();
        return shown.length() > 40 ? shown.substring(0, 40) + "…" : shown;
    }
}
