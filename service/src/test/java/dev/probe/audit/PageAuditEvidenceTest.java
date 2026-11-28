package dev.probe.audit;

import static dev.probe.browser.Pixels.near;
import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.Box;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.browser.PageEvidence;
import dev.probe.browser.PageLoader;
import dev.probe.browser.PageSettler;
import dev.probe.probes.axe.AxeProbe;
import dev.probe.probes.contrast.ContrastProbe;
import dev.probe.probes.interaction.InteractionProbe;
import dev.probe.probes.contrast.FixtureCases;
import java.awt.image.BufferedImage;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * The whole audit with an evidence screenshot, on pages/evidence.html: the image is taken after
 * the contrast probe has put the page back, and each finding's box lines up with it.
 */
class PageAuditEvidenceTest {

    /** The fixture's light pink text, the page's one contrast failure. */
    private static final int PINK = 0xffaaaa;

    @TempDir
    Path folder;

    private static PageAudit audit() {
        return new PageAudit(new PageSettler(), new AxeAudit(new AxeProbe(FixtureCases.JSON)),
                new ContrastAudit(new ContrastProbe(FixtureCases.JSON)),
                new InteractionAudit(new InteractionProbe(FixtureCases.JSON)), new PageEvidence(),
                new ReflowAudit(new dev.probe.probes.reflow.ReflowProbe(FixtureCases.JSON), new PageEvidence()),
                new StructureAudit(new dev.probe.probes.structure.StructureProbe(FixtureCases.JSON)),
                new AltAudit(new dev.probe.probes.alt.AltProbe(FixtureCases.JSON)));
    }

    /** The alt text alerts are boxed on the main screenshot, and counted against 1.1.1. */
    @Test
    void theAltTextAlertsGetBoxesOnTheScreenshot() throws Exception {
        URI page = PageAuditEvidenceTest.class.getResource("/probes/selftest/alt.html").toURI();
        AuditReport report = new PageLoader().withPage(page, p -> audit().run(p, page, folder.resolve("alt.jpg")));

        assertThat(report.images().needsHuman()).isNotEmpty()
                .allSatisfy(f -> assertThat(f.box()).as(f.selector()).isNotNull());
        AuditReport.CriterionCoverage text = report.coverage().criteria().stream()
                .filter(c -> c.criterion().equals("1.1.1")).findFirst().orElseThrow();
        assertThat(text.rules()).contains(new AuditReport.CheckedBy("alt", "alt-suspicious"));
        assertThat(text.needsHuman()).isGreaterThanOrEqualTo(report.images().needsHuman().size());
    }

    /** The page structure check's headings and landmarks are boxed on the main screenshot. */
    @Test
    void theHeadingsAndLandmarksGetBoxesOnTheScreenshot() throws Exception {
        URI page = PageAuditEvidenceTest.class.getResource("/probes/selftest/structure.html").toURI();
        AuditReport report = new PageLoader().withPage(page, p -> audit().run(p, page, folder.resolve("structure.jpg")));

        assertThat(report.structure().headings()).isNotEmpty()
                .filteredOn(h -> !h.text().isEmpty()).allSatisfy(h -> assertThat(h.box()).as(h.selector()).isNotNull());
        assertThat(report.structure().landmarks()).isNotEmpty().allSatisfy(l -> assertThat(l.box()).as(l.selector()).isNotNull());
        AuditReport.CriterionCoverage info = report.coverage().criteria().stream()
                .filter(c -> c.criterion().equals("1.3.1")).findFirst().orElseThrow();
        assertThat(info.rules()).contains(new AuditReport.CheckedBy("structure", "heading-level-skip"));
        assertThat(info.needsHuman()).isGreaterThanOrEqualTo((int) report.structure().needsHuman().stream()
                .filter(f -> f.criteria().contains("1.3.1")).count());
    }

    /**
     * The reflow check runs last, after the main screenshot, so that image shows the page at the
     * width it was measured; its own screenshot, 320 pixels wide, is written beside it.
     */
    @Test
    void theReflowCheckRunsLastWithItsOwnScreenshotBesideTheMainOne() throws Exception {
        URI page = PageAuditEvidenceTest.class.getResource("/probes/selftest/reflow.html").toURI();
        Path file = folder.resolve("page-001.jpg");
        AuditReport report = new PageLoader().withPage(page, p -> audit().run(p, page, file));

        assertThat(report.evidence().width()).as("the main screenshot is the 1280 pixel page").isEqualTo(1280);
        assertThat(report.reflow().evidence().file()).isEqualTo("page-001-320.jpg");
        assertThat(Files.exists(folder.resolve("page-001-320.jpg"))).isTrue();
        assertThat(report.reflow().failed()).isNotEmpty();
        assertThat(report.fixGroups()).extracting(AuditReport.FixGroup::id).contains("reflow-rule-reflow");
        AuditReport.CriterionCoverage reflow = report.coverage().criteria().stream()
                .filter(c -> c.criterion().equals("1.4.10")).findFirst().orElseThrow();
        assertThat(reflow.status()).isEqualTo(AuditReport.CoverageStatus.PARTLY_CHECKED);
        assertThat(reflow.rules()).containsExactly(new AuditReport.CheckedBy("reflow", "reflow"));
        assertThat(reflow.failed()).isEqualTo(report.reflow().failed().size());
    }

    private static URI page() throws Exception {
        return PageAuditEvidenceTest.class.getResource("/pages/evidence.html").toURI();
    }

    @Test
    void withoutAScreenshotThereIsNoEvidenceAndNoBox() throws Exception {
        URI page = page();
        AuditReport report = new PageLoader().withPage(page, p -> audit().run(p, page));

        assertThat(report.evidence()).isNull();
        assertThat(report.reflow().evidence()).isNull();
        assertThat(report.failed()).hasSize(1);
        assertThat(report.failed()).extracting(ContrastFinding::box).containsOnlyNulls();
        assertThat(report.axe().failed()).hasSize(1);
        assertThat(report.axe().failed()).extracting(AuditReport.RuleFinding::box).containsOnlyNulls();
        try (var files = Files.list(folder)) {
            assertThat(files).as("nothing written").isEmpty();
        }
    }

    /** Every contrast list gets boxes: failed, needs a human and exempt (audit.html has all three). */
    @Test
    void everyContrastFindingGetsABox() throws Exception {
        URI page = PageAuditEvidenceTest.class.getResource("/pages/audit.html").toURI();
        AuditReport report = new PageLoader().withPage(page, p -> audit().run(p, page, folder.resolve("audit.jpg")));

        assertThat(report.failed()).isNotEmpty().allSatisfy(f -> assertThat(f.box()).as(f.selector()).isNotNull());
        assertThat(report.needsHuman()).isNotEmpty().allSatisfy(h -> assertThat(h.box()).as(h.selector()).isNotNull());
        assertThat(report.exempt()).isNotEmpty().allSatisfy(e -> assertThat(e.box()).as(e.selector()).isNotNull());
    }

    /**
     * The pixels inside the failure's box are its ink colour. That proves three things at once:
     * the box and the image line up, the ink was visible (the contrast probe hides it for its
     * own screenshots) and its colour was the page's own, not a fix still applied.
     */
    @Test
    void theFailuresBoxOnTheScreenshotShowsItsInk() throws Exception {
        URI page = page();
        Path file = folder.resolve("reports").resolve("page-001.jpg");
        AuditReport report = new PageLoader().withPage(page, p -> audit().run(p, page, file));

        assertThat(report.evidence()).isEqualTo(new AuditReport.Evidence("page-001.jpg", 1280, 2400, false));
        assertThat(report.failed()).hasSize(1);
        ContrastFinding pink = report.failed().getFirst();
        assertThat(pink.selector()).isEqualTo("#ink");
        assertThat(pink.ink()).isEqualTo("#ffaaaa");
        assertThat(pink.fixes()).as("fixes were applied and verified in the page").isNotEmpty();
        Box box = pink.box();
        assertThat(box).isNotNull();
        assertThat(box.x()).isEqualTo(100);
        assertThat(box.y()).isEqualTo(1200);
        assertThat(report.axe().failed()).singleElement().satisfies(rule -> {
            assertThat(rule.selector()).isEqualTo("#noalt");
            assertThat(rule.box()).isEqualTo(new Box(500, 400, 40, 30));
        });

        BufferedImage image = ImageIO.read(file.toFile());
        assertThat(image.getWidth()).isEqualTo(report.evidence().width());
        assertThat(image.getHeight()).isEqualTo(report.evidence().height());
        int inkPixels = 0;
        int nearInk = 0;
        for (int y = (int) box.y(); y < box.y() + box.height(); y++) {
            for (int x = (int) box.x(); x < box.x() + box.width(); x++) {
                int rgb = image.getRGB(x, y) & 0xffffff;
                if (rgb != 0xffffff) {
                    inkPixels++;
                }
                if (near(rgb, PINK)) {
                    nearInk++;
                }
            }
        }
        assertThat(nearInk).as("pixels of the pink ink inside the box (of %d not white)", inkPixels)
                .isGreaterThan(500);
        // Just outside the box, to its left, is white page.
        assertThat(near(image.getRGB((int) box.x() - 20, (int) (box.y() + box.height() / 2)) & 0xffffff, 0xffffff)).isTrue();
    }
}
