package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * The import directions in .claude/skills/project-structure ("Import direction"), checked from
 * the source: each class's {@code import} lines must not reach a package its own package may not
 * use. Before this test the rules were kept by review only, and {@code summary} had come to import
 * a probe's type (December 2026 audit).
 *
 * <p>Only imports are read. A class in the same package needs no import, and every rule here is
 * about another package, so that is enough. Fully qualified names written inline are not seen.
 */
class PackageRulesTest {

    private static final Path MAIN = Path.of("src", "main", "java", "dev", "probe");
    // The imported name, with a wildcard's * kept ("dev.probe.probes.contrast.*"), so it still has
    // a name after its package and is matched like a class import.
    private static final Pattern IMPORT = Pattern.compile("^import\\s+(?:static\\s+)?([\\w.]+\\*?)", Pattern.MULTILINE);

    /**
     * A package (with its subpackages), the imports it may not use, and why. Each forbidden entry
     * is a package name: an import from it or from below it breaks the rule. {@code probes.*}
     * stands for any one probe's package, {@code probes.contrast} and the like, and not for
     * {@code probes} itself.
     */
    private record Rule(String from, List<String> forbidden, String why) {}

    private static final List<Rule> RULES = List.of(
            new Rule("api", List.of("com.microsoft.playwright", "dev.probe.browser", "dev.probe.audit",
                    "dev.probe.worker", "dev.probe.probes", "dev.probe.fixes", "dev.probe.summary", "dev.probe.cli"),
                    "api never imports Playwright or the engine; it reaches the worker only through jobs"),
            new Rule("jobs", engineExcept("jobs"), "jobs imports nothing else from dev.probe"),
            new Rule("guard", engineExcept("guard"), "guard imports nothing else from dev.probe"),
            new Rule("colour", engineExcept("colour"), "colour is the bottom layer"),
            new Rule("browser", engineExcept("browser"), "browser imports nothing else from dev.probe"),
            new Rule("probes", engineExcept("probes", "colour"), "probes.<name> may import only probes and colour"),
            new Rule("summary", List.of("dev.probe.browser", "dev.probe.probes", "dev.probe.fixes"),
                    "summary reads finished reports: copy the type into AuditReport instead"),
            new Rule("fixes", List.of("dev.probe.probes.*"), "fixes must not import probes.<name>"),
            new Rule("", List.of("dev.probe.api", "dev.probe.worker", "dev.probe.cli"),
                    "nothing imports api, worker or cli: they are the outer layers"));

    /** Every dev.probe package except the ones named. */
    private static List<String> engineExcept(String... allowed) {
        List<String> all = new ArrayList<>(List.of("api", "audit", "browser", "cli", "colour", "fixes", "guard", "jobs",
                "probes", "summary", "worker"));
        all.removeAll(List.of(allowed));
        return all.stream().map(p -> "dev.probe." + p).toList();
    }

    /** Whether an import comes from the forbidden package, or from below it. */
    private static boolean reaches(String imported, String forbidden) {
        if (forbidden.endsWith(".*")) {
            // A subpackage of it: one more lower-case name, then the class ("dev.probe.probes.contrast.X").
            String parent = forbidden.substring(0, forbidden.length() - 1);
            return imported.startsWith(parent) && imported.substring(parent.length()).matches("[a-z]\\w*\\..+");
        }
        return imported.startsWith(forbidden + ".");
    }

    @Test
    void everyPackageImportsOnlyWhatItsRulesAllow() throws IOException {
        List<String> broken = new ArrayList<>();
        for (Path file : javaFiles()) {
            String pkg = packageOf(file);
            String source = Files.readString(file);
            Matcher m = IMPORT.matcher(source);
            while (m.find()) {
                String imported = m.group(1);
                for (Rule rule : RULES) {
                    if (!inPackage(pkg, rule.from()) || importsOwnPackage(imported, pkg, rule.from())) {
                        continue;
                    }
                    for (String forbidden : rule.forbidden()) {
                        if (reaches(imported, forbidden)) {
                            broken.add(MAIN.relativize(file) + " imports " + imported + " (" + rule.why() + ")");
                        }
                    }
                }
            }
        }
        assertThat(broken).as("imports that break the project-structure rules").isEmpty();
    }

    /** The canary: a walk that found nothing would pass every rule. */
    @Test
    void readsTheSourceOfEveryRuledPackage() throws IOException {
        List<String> packages = javaFiles().stream().map(PackageRulesTest::packageOf).distinct().toList();
        for (Rule rule : RULES) {
            if (!rule.from().isEmpty()) {
                assertThat(packages).as("a package named %s", rule.from()).anyMatch(p -> inPackage(p, rule.from()));
            }
        }
    }

    private static List<Path> javaFiles() throws IOException {
        try (Stream<Path> walk = Files.walk(MAIN)) {
            return walk.filter(p -> p.toString().endsWith(".java")).toList();
        }
    }

    /** "probes/contrast/InkReport.java" -> "probes.contrast"; a class directly in dev.probe -> "". */
    private static String packageOf(Path file) {
        Path dir = MAIN.relativize(file).getParent();
        return dir == null ? "" : dir.toString().replace(file.getFileSystem().getSeparator(), ".");
    }

    /** Whether pkg is the ruled package or under it. "" rules every package. */
    private static boolean inPackage(String pkg, String ruled) {
        return ruled.isEmpty() || pkg.equals(ruled) || pkg.startsWith(ruled + ".");
    }

    /** The outer-layer rule ("") doesn't stop api, worker or cli importing their own classes. */
    private static boolean importsOwnPackage(String imported, String pkg, String ruled) {
        if (!ruled.isEmpty()) {
            return false;
        }
        String top = pkg.contains(".") ? pkg.substring(0, pkg.indexOf('.')) : pkg;
        return !top.isEmpty() && imported.startsWith("dev.probe." + top + ".");
    }
}
