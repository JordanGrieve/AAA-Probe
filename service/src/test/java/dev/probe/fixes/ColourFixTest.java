package dev.probe.fixes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.probe.colour.Contrast;
import dev.probe.colour.Oklch;
import dev.probe.fixes.ColourFix.Proposal;
import dev.probe.fixes.ColourFix.Goal;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ColourFixTest {

    private static final int WHITE = 0xffffff;

    /**
     * Greys have exact answers: #767676 is the lightest grey with 4.5:1 on white (#777777 is
     * 4.48), and #595959 the lightest with 7:1 (#5a5a5a is 6.90).
     */
    @ParameterizedTest(name = "#{0} on white needs {1}:1 -> {2}")
    @CsvSource({
        "777777, 4.5, #767676",
        "777777, 7,   #595959",
        "aaaaaa, 4.5, #767676",
        "eeeeee, 3,   #949494",
    })
    void greysGetTheLightestGreyThatMeetsTheRatio(String ink, double required, String expected) {
        Proposal fix = ColourFix.closestMeeting(Integer.parseInt(ink, 16), 1, WHITE, required).orElseThrow();

        assertThat(fix.hex()).isEqualTo(expected);
        assertThat(fix.ratio()).isGreaterThanOrEqualTo(required);
    }

    @Test
    void aColouredInkKeepsItsHue() {
        int red = 0xff0000; // 4.0:1 on white
        Proposal fix = ColourFix.closestMeeting(red, 1, WHITE, 4.5).orElseThrow();

        assertThat(fix.ratio()).isGreaterThanOrEqualTo(4.5);
        assertThat(Oklch.fromRgb(fix.rgb()).h()).as("hue in degrees").isCloseTo(Oklch.fromRgb(red).h(), within(3.0));
        assertThat(Oklch.fromRgb(fix.rgb()).l()).as("darker").isLessThan(Oklch.fromRgb(red).l());
    }

    @Test
    void lightInkOnADarkGroundGetsLighter() {
        Proposal fix = ColourFix.closestMeeting(0x666666, 1, 0x000000, 7).orElseThrow();

        assertThat(fix.ratio()).isGreaterThanOrEqualTo(7);
        assertThat(Oklch.fromRgb(fix.rgb()).l()).isGreaterThan(Oklch.fromRgb(0x666666).l());
    }

    /**
     * On a mid-grey ground both directions can reach 3:1. The smaller lightness change wins,
     * which keeps an ink that is a little lighter than the ground on the light side, and vice versa.
     */
    @ParameterizedTest(name = "#{0} on #777777 moves {1}")
    @CsvSource({
        "888888, lighter",
        "666666, darker",
    })
    void whenBothDirectionsWorkTheSmallerChangeWins(String ink, String direction) {
        int inkRgb = Integer.parseInt(ink, 16);
        Proposal fix = ColourFix.closestMeeting(inkRgb, 1, 0x777777, 3).orElseThrow();

        double before = Oklch.fromRgb(inkRgb).l();
        double after = Oklch.fromRgb(fix.rgb()).l();
        assertThat(fix.ratio()).isGreaterThanOrEqualTo(3);
        assertThat(direction.equals("lighter") ? after > before : after < before).as(direction).isTrue();
    }

    @Test
    void theNewColourIsJudgedAtTheElementsOpacity() {
        // At 80% opacity black can still reach 4.5:1 on white, but needs to be darker than #767676.
        Proposal fix = ColourFix.closestMeeting(0x777777, 0.8, WHITE, 4.5).orElseThrow();

        assertThat(fix.ratio()).isGreaterThanOrEqualTo(4.5);
        assertThat(fix.rgb() & 0xff).isLessThan(0x76);
    }

    @Test
    void noColourAtAll20PercentOpacityReaches4point5OnWhite() {
        assertThat(ColourFix.closestMeeting(0x000000, 0.2, WHITE, 4.5)).isEmpty();
    }

    /**
     * The first real-site scan: one grey on three dark grounds, and one accent on two. A single
     * lighter colour each clears every ground; the card ground #232532 is the hardest.
     */
    @ParameterizedTest(name = "#{0} on {1} needs one colour for 7:1 -> {2}")
    @CsvSource({
        "9397ab, 151825 161826 232532, #abb0c4",
        "9184d9, 151825 161826,        #a599ef",
    })
    void oneColourMeetsTheRatioOnEveryGround(String ink, String grounds, String expected) {
        List<Goal> goals = Arrays.stream(grounds.split(" "))
                .map(g -> new Goal(Integer.parseInt(g, 16), 1, 7))
                .toList();

        Proposal fix = ColourFix.closestMeetingAll(Integer.parseInt(ink, 16), goals).orElseThrow();

        assertThat(fix.hex()).isEqualTo(expected);
        assertThat(goals).allSatisfy(t -> assertThat(ratio(fix.rgb(), t.groundRgb())).as("on #%06x", t.groundRgb())
                .isGreaterThanOrEqualTo(7));
        assertThat(fix.ratio()).as("the lowest ratio across the grounds")
                .isEqualTo(goals.stream().mapToDouble(t -> ratio(fix.rgb(), t.groundRgb())).min().orElseThrow());
    }

    /** Each ground alone has a fix, but they point opposite ways, so no one colour works for both. */
    @Test
    void groundsOnBothSidesOfTheInkHaveNoSingleColour() {
        Goal dark = new Goal(0x333333, 1, 4.5);
        Goal light = new Goal(0xbbbbbb, 1, 4.5);

        assertThat(ColourFix.closestMeetingAll(0x777777, List.of(dark))).isPresent();
        assertThat(ColourFix.closestMeetingAll(0x777777, List.of(light))).isPresent();
        assertThat(ColourFix.closestMeetingAll(0x777777, List.of(dark, light))).isEmpty();
    }

    /** Different text sizes in one group need different ratios; each goal keeps its own. */
    @Test
    void eachTargetIsJudgedAgainstItsOwnRequiredRatio() {
        Proposal fix = ColourFix.closestMeetingAll(0x777777, List.of(new Goal(WHITE, 1, 3), new Goal(WHITE, 1, 4.5)))
                .orElseThrow();

        assertThat(fix.hex()).isEqualTo("#767676");
    }

    private static double ratio(int rgb, int ground) {
        return Contrast.ratio(Contrast.luminance(rgb), Contrast.luminance(ground));
    }

    @Test
    void whiteOnMidGreyCanOnlyGoDark() {
        // Nothing lighter than white exists, so the only answer is on the dark side of #777777.
        Proposal fix = ColourFix.closestMeeting(WHITE, 1, 0x777777, 4.5).orElseThrow();

        assertThat(fix.ratio()).isGreaterThanOrEqualTo(4.5);
        assertThat(Oklch.fromRgb(fix.rgb()).l()).isLessThan(Oklch.fromRgb(0x777777).l());
    }
}
