package dev.probe.audit;

import com.microsoft.playwright.Page;
import dev.probe.audit.AuditReport.Images;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.InteractionAudit.Rule;
import dev.probe.probes.alt.AltProbe;
import dev.probe.probes.alt.AltProbe.Image;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * The alt text alerts (WCAG 1.1.1): alt text that is there but may not say what the picture
 * shows. Every alert needs a human: whether alt text is right depends on the picture and the
 * page, which a person must look at. A picture with no alt at all is axe-core's image-alt.
 */
@Component
public class AltAudit {

    static final String PROBE = "alt";
    private static final String HELP = "https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html";

    static final Rule ALT_SUSPICIOUS = new Rule("alt-suspicious", PROBE, "Alt text may not say what the picture shows", HELP);
    static final Rule ALT_LONG = new Rule("alt-long", PROBE, "Alt text is very long", HELP);
    static final Rule ALT_REDUNDANT = new Rule("alt-redundant", PROBE, "Alt text repeats the text beside it", HELP);
    static final Rule ALT_DECORATIVE_LARGE = new Rule("alt-decorative-large", PROBE, "A large picture is marked as decoration",
            HELP);

    /** Every rule, in the order the report lists them in {@code rulesRun}. */
    static final List<Rule> RULES = List.of(ALT_SUSPICIOUS, ALT_LONG, ALT_REDUNDANT, ALT_DECORATIVE_LARGE);

    /** Longer than this, alt text is likely a description that belongs in the page's text. */
    static final int LONG = 150;
    /** At least this wide and tall, a picture marked as decoration is worth a second look. */
    static final int LARGE = 150;

    private static final Pattern FILE_NAME = Pattern.compile(
            "^\\S+\\.(jpe?g|png|gif|webp|svg|avif|bmp|tiff?|heic)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern NO_WORDS = Pattern.compile("^[\\d\\s_\\-.#]+$");
    private static final Set<String> PLACEHOLDERS = Set.of("image", "img", "photo", "photograph", "picture", "pic",
            "graphic", "spacer", "icon", "banner", "untitled", "alt", "alt text", "placeholder", "blank", "thumbnail",
            "image description", "logo image");
    private static final Pattern ANNOUNCED = Pattern.compile(
            "^((an?|the) )?(image|picture|photo|photograph|graphic|icon) of\\b", Pattern.CASE_INSENSITIVE);

    private final AltProbe probe;

    public AltAudit(AltProbe probe) {
        this.probe = probe;
    }

    /** Reads every picture on the page. It doesn't change the page. */
    public Images run(Page page) {
        return of(probe.read(page));
    }

    static Images of(List<Image> images) {
        List<RuleFinding> needsHuman = new ArrayList<>();
        for (Image image : images) {
            if (image.alt() == null) {
                continue;
            }
            String alt = image.alt().strip();
            if (alt.isEmpty()) {
                if (image.width() >= LARGE && image.height() >= LARGE) {
                    needsHuman.add(InteractionAudit.finding(ALT_DECORATIVE_LARGE, image.selector(), image.html(), List.of(
                            String.format(Locale.UK, "It is %d × %d pixels and its alt text is empty, so screen readers skip"
                                    + " it. Check that it is only decoration; if it shows something, its alt text should say"
                                    + " what.", image.width(), image.height()))));
                }
                continue;
            }
            String suspicious = suspicious(alt);
            if (suspicious != null) {
                needsHuman.add(InteractionAudit.finding(ALT_SUSPICIOUS, image.selector(), image.html(), List.of(suspicious)));
            }
            if (alt.length() > LONG) {
                needsHuman.add(InteractionAudit.finding(ALT_LONG, image.selector(), image.html(), List.of(String.format(Locale.UK,
                        "Its alt text is %d characters long. Check whether it is a description that belongs in the page's"
                                + " text, where everyone can read it.", alt.length()))));
            }
            String repeated = repeats(alt, image);
            if (repeated != null) {
                needsHuman.add(InteractionAudit.finding(ALT_REDUNDANT, image.selector(), image.html(), List.of(
                        "Its alt text (“" + alt + "”) is the same as " + repeated
                                + ", so screen reader users hear it twice.")));
            }
        }
        return new Images(RULES.stream().map(Rule::id).toList(), images.size(), List.copyOf(needsHuman));
    }

    /** Why the alt text may not describe the picture, or null when nothing about it stands out. */
    private static String suspicious(String alt) {
        String quoted = "“" + alt + "”";
        if (FILE_NAME.matcher(alt).matches()) {
            return "Its alt text is " + quoted + ", a file name, so a screen reader reads out the file name instead of"
                    + " what the picture shows.";
        }
        if (PLACEHOLDERS.contains(alt.toLowerCase(Locale.ROOT))) {
            return "Its alt text is " + quoted + ", which says there is a picture but not what it shows.";
        }
        if (NO_WORDS.matcher(alt).matches()) {
            return "Its alt text is " + quoted + ", which doesn't say what the picture shows.";
        }
        var announced = ANNOUNCED.matcher(alt);
        if (announced.find()) {
            String start = alt.substring(0, announced.end());
            return "Its alt text starts “" + start + "”: screen readers already say it is a picture, so people hear that"
                    + " twice. Check that the rest says what it shows.";
        }
        return null;
    }

    /** What the alt text repeats, in words ("its link's text"), or null. */
    private static String repeats(String alt, Image image) {
        String said = comparable(alt);
        if (said.equals(comparable(image.linkText()))) {
            return "its link's text";
        }
        if (said.equals(comparable(image.caption()))) {
            return "its caption";
        }
        if (said.equals(comparable(image.besideText()))) {
            return "the text beside it";
        }
        return null;
    }

    /** Lower case, letters and digits only, single spaces: so "Shop now." and "shop now" compare equal. */
    private static String comparable(String text) {
        if (text == null) {
            return "\u0000";
        }
        String plain = text.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+", " ").strip();
        return plain.isEmpty() ? "\u0000" : plain;
    }
}
