package dev.probe;

import static dev.probe.summary.Reports.ghost;
import static dev.probe.summary.Reports.grey5a;
import static dev.probe.summary.Reports.grey777;
import static dev.probe.summary.Reports.hidden;
import static dev.probe.summary.Reports.overGradient;
import static dev.probe.summary.Reports.rule;
import static org.assertj.core.api.Assertions.assertThat;

import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import dev.probe.audit.AuditReport;
import dev.probe.browser.PageSettler;
import dev.probe.summary.Reports;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * The report contract: {@code schema/report.schema.json} at the repository root is what the web
 * viewer reads, and this test holds the engine to it. Real reports, printed by the whole app on
 * fixture pages, and the hand-built reports the summary tests use must all match the schema
 * exactly. The schema forbids unknown fields everywhere, so a field renamed, added or removed on
 * one side only fails here.
 *
 * <p>With {@code -Dprobe.writeFixtures=true} the real reports are also written to
 * {@code web/fixtures/} for the viewer's tests, with the machine's file paths replaced. Off by
 * default, so an ordinary test run never changes tracked files.
 */
@ExtendWith(OutputCaptureExtension.class)
class ReportSchemaTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** Maven runs tests from service/, so the repository root is one level up. */
    private static final Path REPO = Path.of("..");
    private static final Path SCHEMA_FILE = REPO.resolve("schema").resolve("report.schema.json");
    private static final Path FIXTURES = REPO.resolve("web").resolve("fixtures");

    private static JsonNode schemaJson;
    private static Schema schema;

    @BeforeAll
    static void loadSchema() throws IOException {
        schemaJson = JSON.readTree(Files.readString(SCHEMA_FILE, StandardCharsets.UTF_8));
        schema = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12).getSchema(schemaJson);
    }

    /**
     * Fixture name, page on the test classpath, and sections the page must fill (so the check is
     * not vacuous). Every real report is made with a screenshot, so evidence and boxes are checked.
     */
    static Stream<Arguments> pages() {
        return Stream.of(
                Arguments.of("audit", "/pages/audit.html", List.of("/failed/0/fixes/0",
                        "/needsHuman/1", "/exempt/0/exemption", "/notTested/0", "/axe/version",
                        "/fixGroups/0/contrast/fixes/0", "/failed/0/box/x", "/evidence/file")),
                Arguments.of("reveal", "/pages/reveal.html", List.of("/failed/0/box/y",
                        "/conditions/settled/scrollSteps", "/fixGroups/0")),
                Arguments.of("axe", "/probes/selftest/axe.html", List.of("/axe/failed/3/box",
                        "/axe/needsHuman/0", "/fixGroups/0/axeRule/rule")),
                Arguments.of("fix-groups", "/pages/fix-groups.html", List.of("/fixGroups/1/contrast/grounds/2",
                        "/fixGroups/1/contrast/fixes/0/measuredWorstRatio", "/fixGroups/0/contrast/unavailableFixes/1",
                        "/fixGroups/3/contrast/unavailableFixes/0/reason")));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("pages")
    void realReportsMatchTheSchema(String name, String resource, List<String> mustContain, CapturedOutput output,
            @TempDir Path folder) throws Exception {
        URI page = ReportSchemaTest.class.getResource(resource).toURI();
        Path screenshot = folder.resolve(name + ".jpg");

        assertThat(ProbeApplicationTest.runApp(page.toString(), "--screenshot", screenshot.toString())).isEqualTo(0);

        JsonNode report = JSON.readTree(output.getOut());
        assertThat(report.get("schemaVersion").asInt()).isEqualTo(AuditReport.SCHEMA_VERSION);
        for (String pointer : mustContain) {
            assertThat(report.at(pointer).isMissingNode()).as("%s in the %s report", pointer, name).isFalse();
        }
        assertMatchesSchema(report);

        if (Boolean.getBoolean("probe.writeFixtures")) {
            writeFixture(name, resource, (ObjectNode) report, screenshot);
        }
    }

    @Test
    void handBuiltReportsMatchTheSchema() {
        AuditReport contrastOnly = Reports.report("https://example.com/", List.of(grey777(), grey5a(), ghost()),
                List.of(overGradient()), List.of(hidden()));
        AuditReport withAxe = Reports.withAxe(contrastOnly,
                List.of(rule("image-alt", "1.1.1", "A", "img", "https://dequeuniversity.com/rules/axe/4.14/image-alt",
                        List.of("Element does not have an alt attribute"))),
                List.of(rule("identical-links-same-purpose", "2.4.9", "AAA", "a", "https://dequeuniversity.com/rules/axe/4.14/identical-links-same-purpose",
                        List.of())));
        AuditReport settled = withAxe.withSettled(new PageSettler.Settled(3, true, 0, 1));
        // One element with a box and the rest without, as for an element inside a frame.
        AuditReport withEvidence = settled.withEvidence(new AuditReport.Evidence("page-001.jpg", 1280, 2400, false),
                Map.of("img", new AuditReport.Box(8, 120.5, 300, 200)));

        for (AuditReport report : List.of(contrastOnly, withAxe, settled, withEvidence)) {
            assertThat(report.schemaVersion()).isEqualTo(AuditReport.SCHEMA_VERSION);
            assertMatchesSchema(JSON.readTree(JSON.writeValueAsString(report)));
        }
    }

    @Test
    void theSchemaVersionInTheSchemaIsTheEngines() {
        assertThat(schemaJson.at("/properties/schemaVersion/const").isInt()).isTrue();
        assertThat(schemaJson.at("/properties/schemaVersion/const").asInt()).isEqualTo(AuditReport.SCHEMA_VERSION);
    }

    /** Guards the validator itself: if it accepted anything, every test above would pass for nothing. */
    @Test
    void theSchemaRejectsAnUnknownFieldAndAnUnknownValue() {
        ObjectNode valid = (ObjectNode) JSON.readTree(JSON.writeValueAsString(
                Reports.report("https://example.com/", List.of(grey777()), List.of(overGradient()), List.of())));
        assertMatchesSchema(valid);

        ObjectNode extraField = valid.deepCopy();
        extraField.put("score", 97);
        assertThat(messages(extraField)).anyMatch(m -> m.contains("score"));

        ObjectNode unknownReason = valid.deepCopy();
        ((ObjectNode) unknownReason.at("/needsHuman/0")).put("reason", "non-uniform-background");
        assertThat(messages(unknownReason)).anyMatch(m -> m.contains("/needsHuman/0/reason"));

        ObjectNode missingField = valid.deepCopy();
        ((ObjectNode) missingField.at("/target")).remove("finalUrl");
        assertThat(messages(missingField)).anyMatch(m -> m.contains("finalUrl"));

        // The screenshot is named by file name only: a folder breaks as soon as the pair is moved.
        ObjectNode withEvidence = (ObjectNode) JSON.readTree(JSON.writeValueAsString(
                Reports.report("https://example.com/", List.of(grey777()), List.of(), List.of())
                        .withEvidence(new AuditReport.Evidence("page-001.jpg", 1280, 720, false), Map.of())));
        assertMatchesSchema(withEvidence);
        ObjectNode fullPath = withEvidence.deepCopy();
        ((ObjectNode) fullPath.at("/evidence")).put("file", "C:\\results\\page-001.jpg");
        assertThat(messages(fullPath)).anyMatch(m -> m.contains("/evidence/file"));

        ObjectNode unknownKind = withEvidence.deepCopy();
        ObjectNode group = unknownKind.putArray("fixGroups").addObject();
        group.put("id", "x").put("kind", "colour").put("level", "AA").put("count", 1);
        group.putArray("criteria");
        group.putArray("selectors");
        group.putArray("findings");
        group.putNull("contrast");
        group.putNull("axeRule");
        assertThat(messages(unknownKind)).anyMatch(m -> m.contains("/fixGroups/0/kind"));
    }

    /**
     * Every object in the schema is closed and fully required (the engine always writes every
     * field, null when empty), and every property says what it means. A field added to the schema
     * without these would let the engine and the viewer drift apart unnoticed.
     */
    @Test
    void everyObjectInTheSchemaIsClosedFullyRequiredAndDescribed() {
        List<String> problems = new ArrayList<>();
        checkObjects(schemaJson, "#", problems);
        assertThat(problems).isEmpty();
    }

    /** The viewer may show these descriptions, so they follow the report's wording rule (HANDOFF §10). */
    @Test
    void theSchemaMakesNoComplianceClaim() throws IOException {
        String text = Files.readString(SCHEMA_FILE, StandardCharsets.UTF_8).toLowerCase(Locale.ROOT);
        assertThat(List.of("compliant", "compliance", "passes wcag", "conform"))
                .allSatisfy(word -> assertThat(text).doesNotContain(word));
    }

    private static void checkObjects(JsonNode node, String where, List<String> problems) {
        if (node.isObject() && node.has("properties")) {
            JsonNode properties = node.get("properties");
            Set<String> names = new TreeSet<>();
            for (Map.Entry<String, JsonNode> property : properties.properties()) {
                names.add(property.getKey());
                if (property.getValue().path("description").asString("").isBlank()) {
                    problems.add(where + "/properties/" + property.getKey() + " has no description");
                }
            }
            if (!node.path("additionalProperties").isBoolean() || node.get("additionalProperties").asBoolean()) {
                problems.add(where + " does not set additionalProperties to false");
            }
            Set<String> required = new TreeSet<>();
            node.path("required").forEach(r -> required.add(r.asString()));
            if (!required.equals(names)) {
                problems.add(where + " requires " + required + " but has properties " + names);
            }
        }
        if (node.isObject()) {
            for (Map.Entry<String, JsonNode> child : node.properties()) {
                checkObjects(child.getValue(), where + "/" + child.getKey(), problems);
            }
        } else if (node.isArray()) {
            for (int i = 0; i < node.size(); i++) {
                checkObjects(node.get(i), where + "/" + i, problems);
            }
        }
    }

    private static void assertMatchesSchema(JsonNode report) {
        assertThat(messages(report)).as("schema errors in report:%n%s", report.toPrettyString()).isEmpty();
    }

    private static List<String> messages(JsonNode report) {
        return schema.validate(report).stream().map(Object::toString).toList();
    }

    /**
     * Writes a validated real report and its screenshot for the viewer's tests, as a pair that
     * travels together: {@code <name>.json} names {@code <name>.jpg}. The file URL of the page is
     * replaced with a fixed one, so the file does not carry this machine's folders.
     */
    private static void writeFixture(String name, String resource, ObjectNode report, Path screenshot)
            throws IOException {
        ObjectNode target = (ObjectNode) report.get("target");
        String url = "file:///probe/test-pages" + resource;
        target.put("requestedUrl", url);
        target.put("finalUrl", url);
        assertThat(report.at("/evidence/file").asString()).isEqualTo(name + ".jpg");
        assertMatchesSchema(report);
        Files.createDirectories(FIXTURES);
        String json = JSON.writerWithDefaultPrettyPrinter().writeValueAsString(report).replace("\r\n", "\n") + "\n";
        Files.writeString(FIXTURES.resolve(name + ".json"), json, StandardCharsets.UTF_8);
        Files.copy(screenshot, FIXTURES.resolve(name + ".jpg"), StandardCopyOption.REPLACE_EXISTING);
    }
}
