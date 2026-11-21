package dev.probe.browser;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.browser.PageEvidence.Box;
import dev.probe.browser.PageEvidence.Capture;
import java.awt.image.BufferedImage;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The evidence screenshot and element boxes, in real Chromium on pages with elements at known places. */
class PageEvidenceTest {

    @TempDir
    Path folder;

    private static URI page(String name) throws Exception {
        return PageEvidenceTest.class.getResource("/pages/" + name).toURI();
    }

    /**
     * Boxes are in page coordinates whatever the current scroll: scrolled 500px down, the box
     * of an element 200px from the top is still at y = 200, not -300.
     */
    @Test
    void boxesAreInPageCoordinatesWhereverThePageIsScrolled() throws Exception {
        new PageLoader().withPage(page("evidence.html"), p -> {
            p.evaluate("() => window.scrollTo({ top: 500, left: 0, behavior: 'instant' })");
            assertThat(p.evaluate("window.scrollY")).as("the page really scrolled").isEqualTo(500);

            List<Box> boxes = new PageEvidence().boxes(p, List.of("#near", "#far"));

            assertThat(boxes).containsExactly(new Box(100, 200, 300, 50), new Box(40, 2000, 120, 80));
            return null;
        });
    }

    /**
     * An element inside a frame is drawn in another document: no box, rather than one in the
     * wrong place (or the frame's own box). The same for a selector that matches nothing, one
     * that is not CSS, and an element with no size.
     */
    @Test
    void noBoxForFramedMissingOrEmptyElements() throws Exception {
        new PageLoader().withPage(page("evidence.html"), p -> {
            List<Box> boxes = new PageEvidence().boxes(p,
                    List.of("#frame >>> frame >>> #inside", "#nothing-here", "p[", "#empty", "#frame"));

            assertThat(boxes).containsExactly(null, null, null, null, new Box(600, 100, 300, 150));
            return null;
        });
    }

    @Test
    void writesOneFullPageJpegAtCssPixels() throws Exception {
        Path file = folder.resolve("shot.jpg");
        Capture capture = new PageLoader().withPage(page("evidence.html"), p -> {
            p.evaluate("() => window.scrollTo({ top: 900, left: 0, behavior: 'instant' })");
            return new PageEvidence().capture(p, List.of("#near", "#far", "#frame >>> frame >>> #inside"), file);
        });

        byte[] bytes = Files.readAllBytes(file);
        assertThat(Arrays.copyOf(bytes, 3)).as("JPEG start-of-image marker").containsExactly(0xFF, 0xD8, 0xFF);
        BufferedImage image = ImageIO.read(file.toFile());
        assertThat(image.getWidth()).isEqualTo(PageLoader.VIEWPORT_WIDTH);
        assertThat(image.getHeight()).as("the whole 2400px page, not one screen").isEqualTo(2400);
        assertThat(capture.screenshot()).isEqualTo(new PageEvidence.Screenshot(1280, 2400, false));
        assertThat(capture.boxes()).containsExactly(new Box(100, 200, 300, 50), new Box(40, 2000, 120, 80), null);
        // #far is light blue (#ddeeff) on white; its box in the image must be that colour.
        int centre = image.getRGB(40 + 60, 2000 + 40) & 0xffffff;
        assertThat(Pixels.near(centre, 0xddeeff)).as("pixel at the centre of #far's box is #%06x", centre).isTrue();
    }

    /**
     * A 20,000px page is cut at 15,000px, and says so. An element wholly below the cut is not in
     * the image, so it has no box.
     */
    @Test
    void capsTheHeightOfATallPage() throws Exception {
        Path file = folder.resolve("tall.jpg");
        Capture capture = new PageLoader().withPage(page("tall.html"),
                p -> new PageEvidence().capture(p, List.of("#top", "#below"), file));

        BufferedImage image = ImageIO.read(file.toFile());
        assertThat(image.getHeight()).isEqualTo(PageEvidence.MAX_HEIGHT);
        assertThat(image.getWidth()).isEqualTo(PageLoader.VIEWPORT_WIDTH);
        assertThat(capture.screenshot()).isEqualTo(new PageEvidence.Screenshot(1280, PageEvidence.MAX_HEIGHT, true));
        assertThat(capture.boxes()).containsExactly(new Box(10, 100, 50, 50), null);
    }
}
