package dev.probe.browser;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.ScreenshotAnimations;
import com.microsoft.playwright.options.ScreenshotCaret;
import com.microsoft.playwright.options.ScreenshotScale;
import com.microsoft.playwright.options.ScreenshotType;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import org.springframework.stereotype.Component;

/**
 * The evidence for a report: one clean full-page screenshot of the page as it was measured,
 * and where each finding's element sits on it. A viewer outlines a finding by drawing its box
 * on the image, and crops around it, so one image serves every finding.
 *
 * <p>Call it after every probe has finished and put the page back: the contrast probe's own
 * screenshots hide the text, so they can't be used for this.
 *
 * <p>Screenshots of a client's page can show personal data. This one is only written where
 * the caller asks, next to the report.
 */
@Component
public class PageEvidence {

    /** Taller pages are cut off here, so one very long page can't make a huge image. CSS pixels. */
    public static final int MAX_HEIGHT = 15_000;
    /** JPEG quality, 0 to 100: small files with text still readable. */
    static final int JPEG_QUALITY = 80;

    private static final String BOXES = PageSettler.readScript("boxes.js");
    private static final String SCROLL_TO_TOP = "() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' })";
    private static final String PAGE_SIZE = "() => ({"
            + " width: Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0),"
            + " height: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0) })";

    /**
     * Scrolls to the top, finds each selector's box, then writes the screenshot as a JPEG to
     * {@code file}. Playwright creates missing parent folders.
     *
     * @param selectors the findings' selectors; the boxes come back in the same order
     */
    public Capture capture(Page page, List<String> selectors, Path file) {
        // At the top, position: fixed elements sit where the screenshot draws them.
        page.evaluate(SCROLL_TO_TOP);
        List<Box> boxes = boxes(page, selectors);

        Map<?, ?> size = (Map<?, ?>) page.evaluate(PAGE_SIZE);
        int pageWidth = ((Number) size.get("width")).intValue();
        int pageHeight = ((Number) size.get("height")).intValue();
        boolean clipped = pageHeight > MAX_HEIGHT;

        Page.ScreenshotOptions options = new Page.ScreenshotOptions()
                .setFullPage(true)
                .setType(ScreenshotType.JPEG)
                .setQuality(JPEG_QUALITY)
                // One image pixel per CSS pixel, so the boxes need no scaling.
                .setScale(ScreenshotScale.CSS)
                // The same as the contrast probe's screenshots, so this shows what was measured.
                .setAnimations(ScreenshotAnimations.DISABLED)
                .setCaret(ScreenshotCaret.HIDE)
                .setPath(file);
        if (clipped) {
            // With fullPage, the clip is in page coordinates: this keeps the top MAX_HEIGHT pixels.
            options.setClip(0, 0, pageWidth, MAX_HEIGHT);
        }
        byte[] jpeg = page.screenshot(options);

        int[] imageSize = jpegSize(jpeg);
        Screenshot screenshot = new Screenshot(imageSize[0], imageSize[1], clipped);
        List<Box> onImage = new ArrayList<>(boxes.size());
        for (Box box : boxes) {
            onImage.add(box != null && box.overlaps(screenshot.width(), screenshot.height()) ? box : null);
        }
        return new Capture(screenshot, onImage);
    }

    /**
     * Each selector's box in document coordinates (as if scrolled to the top), whatever the
     * page's current scroll, or null where it can't be drawn. One call into the page for all
     * of them. See boxes.js for when a box is null.
     */
    public List<Box> boxes(Page page, List<String> selectors) {
        List<?> raw = (List<?>) page.evaluate(BOXES, selectors);
        List<Box> boxes = new ArrayList<>(raw.size());
        for (Object entry : raw) {
            if (entry == null) {
                boxes.add(null);
            } else {
                Map<?, ?> box = (Map<?, ?>) entry;
                boxes.add(new Box(number(box, "x"), number(box, "y"), number(box, "width"), number(box, "height")));
            }
        }
        return boxes;
    }

    private static double number(Map<?, ?> map, String key) {
        return ((Number) map.get(key)).doubleValue();
    }

    /** Width and height from the JPEG's header, without decoding the image. */
    private static int[] jpegSize(byte[] jpeg) {
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(jpeg))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw new IllegalStateException("The screenshot is not an image Java can read");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in);
                return new int[] {reader.getWidth(0), reader.getHeight(0)};
            } finally {
                reader.dispose();
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * The screenshot that was written.
     *
     * @param width image width in CSS pixels (the page's width)
     * @param height image height in CSS pixels, at most {@link #MAX_HEIGHT}
     * @param clipped true when the page was taller than {@link #MAX_HEIGHT} and was cut off
     */
    public record Screenshot(int width, int height, boolean clipped) {}

    /**
     * An element's border box in CSS pixels, from the top-left of the page scrolled to the top.
     * The same coordinates as the screenshot's pixels.
     */
    public record Box(double x, double y, double width, double height) {

        /** Whether any part of the box is inside an image of this size. */
        boolean overlaps(int imageWidth, int imageHeight) {
            return x < imageWidth && y < imageHeight && x + width > 0 && y + height > 0;
        }
    }

    /**
     * @param boxes one per selector, in order; null where the element can't be drawn on this
     *     screenshot, including an element wholly below a clipped screenshot's last row
     */
    public record Capture(Screenshot screenshot, List<Box> boxes) {}
}
