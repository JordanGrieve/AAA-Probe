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
 * Every Docker image the tests start (Testcontainers) is pinned by digest, as the Dockerfile's
 * and deploy/local/compose.yaml's are (ENGINEERING.md §8). A tag such as {@code postgres:17}
 * moves whenever its publisher pushes a new build, so the same commit could test against
 * different bytes from one day to the next, or against an image someone swapped.
 *
 * <p>Dependabot doesn't read Java, so it never updates these. To move to a newer image:
 * {@code docker pull postgres:17-alpine}, then
 * {@code docker inspect --format '{{index .RepoDigests 0}}' postgres:17-alpine}, which prints
 * {@code postgres@sha256:…}: write that, and the tag it came from in the comment beside it.
 * Not {@code postgres:17-alpine@sha256:…}: Testcontainers reads a tag and a digest together as
 * an image called "postgres:17-alpine" and refuses it. Keep the alpine one the same as
 * deploy/local/compose.yaml's.
 */
class PinnedImagesTest {

    private static final Path TESTS = Path.of("src", "test", "java");

    /** The first argument of a Testcontainers container's constructor, or of DockerImageName.parse. */
    private static final Pattern IMAGE_ARGUMENT =
            Pattern.compile("(?:new\\s+\\w*Container\\s*(?:<[^>]*>)?|DockerImageName\\.parse)\\s*\\(\\s*([^,)]*)");

    private static final Pattern PINNED = Pattern.compile("\"[^\"@]+@sha256:[0-9a-f]{64}\"");

    @Test
    void everyContainerImageIsPinnedByDigest() throws IOException {
        List<String> images = new ArrayList<>();
        List<String> unpinned = new ArrayList<>();
        try (Stream<Path> files = Files.walk(TESTS)) {
            for (Path file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
                Matcher matcher = IMAGE_ARGUMENT.matcher(Files.readString(file));
                while (matcher.find()) {
                    String argument = matcher.group(1).strip();
                    if (argument.startsWith("DockerImageName.parse")) {
                        continue; // that call is matched, and checked, on its own
                    }
                    images.add(argument);
                    // An image named by a constant or a variable can't be read from here, so it
                    // counts as unpinned: write the image where the container is made.
                    if (!PINNED.matcher(argument).matches()) {
                        unpinned.add(TESTS.relativize(file) + ": " + argument);
                    }
                }
            }
        }

        // Some images must be found, or a change to how containers are written would let this
        // test pass without checking anything.
        assertThat(images).as("container images found in %s", TESTS).isNotEmpty();
        assertThat(unpinned).as("images not pinned by digest (see this test's comment for how)").isEmpty();
    }
}
