package dev.probe.summary;

import java.math.BigDecimal;
import java.util.Locale;

/**
 * Turns values into safe GitHub Markdown table cells.
 *
 * <p>Text and selectors come from the scanned page, which anyone could have written. Without
 * escaping, a page could put a link, an image or a broken table into the job summary. Every
 * character Markdown or HTML gives a meaning to is escaped, and line breaks become spaces
 * because a table row must stay on one line.
 */
final class Markdown {

    /** Long page text is cut here; the JSON report keeps it whole. */
    static final int MAX_TEXT_CHARS = 80;

    private Markdown() {}

    /** Page text: shortened, with every special character escaped. */
    static String text(String raw) {
        String flat = oneLine(raw);
        if (flat.length() > MAX_TEXT_CHARS) {
            flat = flat.substring(0, MAX_TEXT_CHARS) + "…";
        }
        return escape(flat);
    }

    /** Escaped but never shortened, for URLs and messages: a cut URL could name the wrong page. */
    static String escape(String raw) {
        String flat = oneLine(raw);
        StringBuilder out = new StringBuilder();
        for (char c : flat.toCharArray()) {
            switch (c) {
                case '&' -> out.append("&amp;");
                case '<' -> out.append("&lt;");
                case '>' -> out.append("&gt;");
                case '\\', '`', '*', '_', '[', ']', '(', ')', '#', '|', '!', '~' -> out.append('\\').append(c);
                default -> out.append(c);
            }
        }
        return out.toString();
    }

    /**
     * A code span, for selectors and CSS. Nothing inside a code span is formatted, except that a
     * table still splits on |, so | is escaped. A value containing a backtick is fenced with two.
     */
    static String code(String raw) {
        String flat = oneLine(raw).replace("|", "\\|");
        String fence = flat.contains("`") ? "``" : "`";
        return fence + (fence.length() > 1 ? " " + flat + " " : flat) + fence;
    }

    /**
     * A contrast ratio for display, cut (never rounded up) to two decimals: 4.4999 shows as
     * 4.49:1, never 4.50:1, because 4.4999 does not meet 4.5.
     */
    static String ratio(double ratio) {
        return String.format(Locale.ROOT, "%.2f:1", Math.floor(ratio * 100) / 100);
    }

    /** A required ratio as WCAG writes it: 4.5:1, 7:1, 3:1. */
    static String required(double required) {
        return BigDecimal.valueOf(required).stripTrailingZeros().toPlainString() + ":1";
    }

    private static String oneLine(String raw) {
        return raw == null ? "" : raw.replaceAll("\\s+", " ").strip();
    }
}
