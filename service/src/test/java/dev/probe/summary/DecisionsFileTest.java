package dev.probe.summary;

import static dev.probe.summary.Reports.JSON;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;

/**
 * The decisions file contract: {@code schema/decisions.schema.json}, and the engine's reader
 * {@link DecisionsFile}, agree on every example in {@code schema/decisions-examples.json}. The
 * viewer's reader is held to the same examples in {@code web/tests/unit/decisions.test.ts}.
 */
class DecisionsFileTest {

    private static final Path REPO = Path.of("..");
    private static final Path SCHEMA = REPO.resolve("schema").resolve("decisions.schema.json");
    private static final Path EXAMPLES = REPO.resolve("schema").resolve("decisions-examples.json");
    /** The decisions file SummaryCommandTest applies to a real report (src/test/resources/decisions/). */
    private static final Path SUMMARY_TEST = Path.of("src", "test", "resources", "decisions", "decisions.json");

    private static Schema schema;

    @BeforeAll
    static void loadSchema() throws IOException {
        schema = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12)
                .getSchema(JSON.readTree(Files.readString(SCHEMA, StandardCharsets.UTF_8)));
    }

    private static Stream<Arguments> examples(String list) throws IOException {
        JsonNode file = JSON.readTree(Files.readString(EXAMPLES, StandardCharsets.UTF_8));
        List<Arguments> out = new ArrayList<>();
        for (JsonNode example : file.get(list)) {
            JsonNode mentions = example.get("mentions");
            out.add(Arguments.of(example.get("about").asString(), example.get("file"),
                    mentions == null ? "" : mentions.asString()));
        }
        assertThat(out).as("examples in %s", list).isNotEmpty();
        return out.stream();
    }

    static Stream<Arguments> valid() throws IOException {
        return examples("valid");
    }

    static Stream<Arguments> invalid() throws IOException {
        return examples("invalid");
    }

    static Stream<Arguments> invalidBeyondSchema() throws IOException {
        return examples("invalidBeyondSchema");
    }

    private static List<String> schemaErrors(JsonNode file) {
        return schema.validate(file).stream().map(Object::toString).toList();
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("valid")
    void validExamplesAreReadBySchemaAndReader(String about, JsonNode file, String unused) throws Exception {
        assertThat(schemaErrors(file)).isEmpty();
        DecisionsFile read = DecisionsFile.parse(file.toString(), "example.json", JSON);
        assertThat(read.decisions()).hasSize(file.get("decisions").size());
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalid")
    void invalidExamplesAreRefusedBySchemaAndReader(String about, JsonNode file, String mentions) {
        assertThat(schemaErrors(file)).isNotEmpty();
        assertThatThrownBy(() -> DecisionsFile.parse(file.toString(), "example.json", JSON))
                .isInstanceOf(DecisionsFile.Invalid.class)
                .hasMessageContaining(mentions);
    }

    /** What JSON Schema can't say: a real day, and one decision per finding per page. */
    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidBeyondSchema")
    void theReaderAlsoRefusesWhatTheSchemaCannotCheck(String about, JsonNode file, String mentions) {
        assertThat(schemaErrors(file)).isEmpty();
        assertThatThrownBy(() -> DecisionsFile.parse(file.toString(), "example.json", JSON))
                .isInstanceOf(DecisionsFile.Invalid.class)
                .hasMessageContaining(mentions);
    }

    @Test
    void readsEveryField() throws Exception {
        String text = """
                {"decisionsVersion": 1, "decisions": [
                  {"page": "https://example.com/", "key": "text-contrast|main > p", "fingerprint": "Grey 777|#777777|#ffffff",
                   "decision": "false-positive", "note": "On a dark image.", "by": "Sam", "date": "2026-11-21"},
                  {"page": "https://example.com/", "key": "image-alt|img", "fingerprint": "<img>",
                   "decision": "does-not-meet", "note": "Says nothing.", "date": "2026-11-22"}
                ]}""";

        DecisionsFile file = DecisionsFile.parse(text, "probe-decisions.json", JSON);

        assertThat(file.source()).isEqualTo("probe-decisions.json");
        assertThat(file.given()).isTrue();
        assertThat(file.decisions()).containsExactly(
                new Decision("https://example.com/", "text-contrast|main > p", "Grey 777|#777777|#ffffff",
                        Decision.Kind.FALSE_POSITIVE, "On a dark image.", "Sam", "2026-11-21"),
                new Decision("https://example.com/", "image-alt|img", "<img>", Decision.Kind.DOES_NOT_MEET,
                        "Says nothing.", null, "2026-11-22"));
    }

    @Test
    void notJsonNamesTheFile() {
        assertThatThrownBy(() -> DecisionsFile.parse("{ not json", "probe-decisions.json", JSON))
                .isInstanceOf(DecisionsFile.Invalid.class)
                .hasMessageContaining("probe-decisions.json isn't valid JSON");
    }

    @Test
    void theSummaryTestFileIsValid() throws Exception {
        JsonNode file = JSON.readTree(Files.readString(SUMMARY_TEST, StandardCharsets.UTF_8));
        assertThat(schemaErrors(file)).isEmpty();
        assertThat(DecisionsFile.read(SUMMARY_TEST, JSON).decisions()).isNotEmpty();
        // And its invalid twin, refused for the reason it gives.
        Path invalid = SUMMARY_TEST.resolveSibling("decisions-invalid.json");
        assertThatThrownBy(() -> DecisionsFile.read(invalid, JSON)).hasMessageContaining("decisions[0].note is empty");
    }
}
