package dev.probe.fixes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.probe.colour.Oklch;
import dev.probe.fixes.ColourFix.Proposal;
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

    @Test
    void whiteOnMidGreyCanOnlyGoDark() {
        // Nothing lighter than white exists, so the only answer is on the dark side of #777777.
        Proposal fix = ColourFix.closestMeeting(WHITE, 1, 0x777777, 4.5).orElseThrow();

        assertThat(fix.ratio()).isGreaterThanOrEqualTo(4.5);
        assertThat(Oklch.fromRgb(fix.rgb()).l()).isLessThan(Oklch.fromRgb(0x777777).l());
    }
}
