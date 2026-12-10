package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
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
     * A package (with its subpackages, unless {@code only} says just that one), the imports it may
     * not use, and why. Each forbidden entry is a package name: an import from it or from below it
     * breaks the rule. {@code probes.*} stands for any one probe's package, {@code probes.contrast}
     * and the like, and not for {@code probes} itself.
     */
    private record Rule(String from, boolean only, List<String> forbidden, String why) {
        Rule(String from, List<String> forbidden, String why) {
            this(from, false, forbidden, why);
        }

        boolean covers(String pkg) {
            return only ? pkg.equals(from) : inPackage(pkg, from);
        }
    }

    private static final List<Rule> RULES = List.of(
            new Rule("api", List.of("com.microsoft.playwright", "dev.probe.browser", "dev.probe.audit",
                    "dev.probe.worker", "dev.probe.probes", "dev.probe.fixes", "dev.probe.summary", "dev.probe.cli"),
                    "api never imports Playwright or the engine; it reaches the worker only through jobs"),
            new Rule("jobs", engineExcept("jobs"), "jobs imports nothing else from dev.probe"),
            new Rule("guard", engineExcept("guard"), "guard imports nothing else from dev.probe"),
            new Rule("pages", engineExcept("pages"), "pages imports nothing else from dev.probe"),
            new Rule("colour", engineExcept("colour"), "colour is the bottom layer"),
            new Rule("browser", engineExcept("browser"), "browser imports nothing else from dev.probe"),
            new Rule("probes", engineExcept("probes", "colour"), "probes.<name> may import only probes and colour"),
            // The line above lets colour into probes itself too: that is for probes.<name> only.
            new Rule("probes", true, List.of("dev.probe.colour"),
                    "probes itself imports nothing else from dev.probe; only probes.<name> may use colour"),
            new Rule("summary", List.of("dev.probe.browser", "dev.probe.probes", "dev.probe.fixes"),
                    "summary reads finished reports: copy the type into AuditReport instead"),
            new Rule("fixes", List.of("dev.probe.probes.*"), "fixes must not import probes.<name>"),
            new Rule("", List.of("dev.probe.api", "dev.probe.worker", "dev.probe.cli"),
                    "nothing imports api, worker or cli: they are the outer layers"));

    /** Every dev.probe package except the ones named. */
    private static List<String> engineExcept(String... allowed) {
        List<String> all = new ArrayList<>(List.of("api", "audit", "browser", "cli", "colour", "fixes", "guard", "jobs",
                "pages", "probes", "summary", "worker"));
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
                    if (!rule.covers(pkg) || importsOwnPackage(imported, pkg, rule.from())) {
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

    /**
     * "No cycles" (project-structure): the rules above name imports one package may not use, but
     * not every pair, so a new import can close a loop that no rule names: audit importing
     * summary, which already imports audit, broke nothing above (CodeRabbit on #84).
     */
    @Test
    void noPackageImportsItsWayBackToItself() throws IOException {
        Map<String, Set<String>> edges = new TreeMap<>();
        for (Path file : javaFiles()) {
            String pkg = packageOf(file);
            Matcher m = IMPORT.matcher(Files.readString(file));
            while (m.find()) {
                String target = projectPackage(m.group(1));
                if (target != null && !target.equals(pkg)) {
                    edges.computeIfAbsent(pkg, k -> new TreeSet<>()).add(target);
                }
            }
        }
        assertThat(edges).as("the import graph between dev.probe's packages").isNotEmpty();

        List<String> cycles = new ArrayList<>();
        for (String start : edges.keySet()) {
            List<String> loop = pathBack(start, start, edges, new HashSet<>());
            if (loop != null) {
                cycles.add(String.join(" -> ", loop.stream().map(p -> p.isEmpty() ? "dev.probe" : p).toList()));
            }
        }
        assertThat(cycles).as("packages that import their way back to themselves").isEmpty();
    }

    /** The dev.probe package an import comes from ("colour" for dev.probe.colour.Contrast.ratio), or null. */
    private static String projectPackage(String imported) {
        if (!imported.startsWith("dev.probe.")) {
            return null;
        }
        List<String> parts = new ArrayList<>();
        for (String part : imported.substring("dev.probe.".length()).split("\\.")) {
            if (part.equals("*") || !Character.isLowerCase(part.charAt(0))) {
                break;
            }
            parts.add(part);
        }
        return String.join(".", parts);
    }

    /** A path of imports from node to target (node first, target last), or null if there is none. */
    private static List<String> pathBack(String node, String target, Map<String, Set<String>> edges, Set<String> seen) {
        for (String next : edges.getOrDefault(node, Set.of())) {
            if (next.equals(target)) {
                return new ArrayList<>(List.of(node, next));
            }
            if (seen.add(next)) {
                List<String> rest = pathBack(next, target, edges, seen);
                if (rest != null) {
                    rest.addFirst(node);
                    return rest;
                }
            }
        }
        return null;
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
