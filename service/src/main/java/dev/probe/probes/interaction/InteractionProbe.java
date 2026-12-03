package dev.probe.probes.interaction;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.ScreenshotAnimations;
import com.microsoft.playwright.options.ScreenshotCaret;
import dev.probe.probes.ProbeScripts;
import dev.probe.probes.ProbeWorld;
import dev.probe.probes.interaction.KeyboardWalk.AfterWalk;
import dev.probe.probes.interaction.KeyboardWalk.Ended;
import dev.probe.probes.interaction.KeyboardWalk.Focused;
import dev.probe.probes.interaction.KeyboardWalk.Rect;
import dev.probe.probes.interaction.KeyboardWalk.TabStop;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Uses the page the way people who don't use a mouse do: presses Tab through it, as a keyboard
 * user would, and reads form fields' labels against their names, as voice control would.
 *
 * <p>The walk presses real keys (Playwright's keyboard, so the page sees ordinary key events)
 * and, at each stop, photographs the element with focus and again with focus taken off it, so
 * {@link FocusChange} can say what focus changed on screen. Focus is given back before the next
 * Tab, so the walk carries on from where it was.
 *
 * <p>The page must be scrolled to the top and at rest (settled) before the walk; after it, focus
 * is taken off and the page is scrolled back to the top.
 */
@Component
public class InteractionProbe {

    /** The most stops one walk checks: past this, a page is long enough to sample, and the scan must end. */
    public static final int MAX_STOPS = 150;

    /** The most time one walk takes, whatever the page. */
    public static final Duration WALK_TIME = Duration.ofSeconds(25);

    /** Tab presses allowed inside one frame before the walk gives up on getting out of it. */
    static final int MAX_TABS_IN_FRAME = 100;

    /** Pixels photographed around the element, for outlines drawn outside its box. */
    static final int MARGIN = 8;

    private static final String KEY = "probe.interaction";
    private static final String INSTALL = ProbeScripts.installer("interaction.js", KEY);
    private static final String START = ProbeScripts.method(KEY, "start");
    private static final String CURRENT = ProbeScripts.method(KEY, "current");
    private static final String REVEAL = ProbeScripts.method(KEY, "reveal");
    private static final String BLUR = ProbeScripts.method(KEY, "blur");
    private static final String REFOCUS = ProbeScripts.method(KEY, "refocus");
    private static final String FINISH = ProbeScripts.method(KEY, "finish");
    private static final String FIELD_LABELS = ProbeScripts.method(KEY, "fieldLabels");

    private final JsonMapper json;

    public InteractionProbe(JsonMapper json) {
        this.json = json;
    }

    /** Presses Tab through the page, from the top, and checks each stop. */
    public KeyboardWalk walk(Page page) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            return walk(page, world);
        }
    }

    /** The walk, with the probe in {@code world}: it numbers the elements it reaches and keeps them there. */
    private KeyboardWalk walk(Page page, ProbeWorld world) {
        world.evaluate(INSTALL);
        world.evaluate(START);
        long deadline = System.nanoTime() + WALK_TIME.toNanos();

        List<TabStop> stops = new ArrayList<>();
        // The probe's number for each element reached, to its place in stops.
        Map<Integer, Integer> reached = new HashMap<>();
        Ended ended = null;
        List<Integer> loop = List.of();
        int framesEntered = 0;
        boolean escapedALoop = false;

        while (ended == null) {
            if (stops.size() >= MAX_STOPS) {
                ended = Ended.STOP_LIMIT;
                break;
            }
            if (System.nanoTime() > deadline) {
                ended = Ended.TIME_LIMIT;
                break;
            }
            page.keyboard().press("Tab");
            Focused focused = current(world);

            if (focused.kind().equals("frame") && !stops.isEmpty()
                    && stops.getLast().focused().id() == focused.id()) {
                // Still inside the frame entered at the last stop: keep pressing Tab until focus comes out.
                Focused out = leaveFrame(page, world, focused);
                if (out == null) {
                    ended = Ended.TIME_LIMIT;
                    break;
                }
                focused = out;
            }
            if (focused.kind().equals("none")) {
                ended = stops.isEmpty() ? Ended.NO_STOPS : Ended.END_OF_PAGE;
                break;
            }

            Integer seenAt = reached.get(focused.id());
            if (seenAt != null) {
                if (seenAt == 0) {
                    // Back to the first stop without passing the page itself: the page sends focus round. Everything was reached.
                    ended = Ended.END_OF_PAGE;
                    break;
                }
                List<Integer> round = new ArrayList<>();
                for (int i = seenAt; i < stops.size(); i++) {
                    round.add(i);
                }
                if (!escapedALoop && escapes(page, world, stops, round)) {
                    // Escape let focus out, as people try: not a trap. Carry on from where it went.
                    escapedALoop = true;
                    focused = current(world);
                    if (focused.kind().equals("none")) {
                        ended = Ended.END_OF_PAGE;
                        break;
                    }
                    if (reached.containsKey(focused.id())) {
                        ended = Ended.END_OF_PAGE;
                        break;
                    }
                } else {
                    ended = Ended.TRAPPED;
                    loop = List.copyOf(round);
                    break;
                }
            }

            reached.put(focused.id(), stops.size());
            if (focused.kind().equals("frame")) {
                framesEntered++;
                stops.add(new TabStop(stops.size() + 1, focused, null));
            } else {
                stops.add(new TabStop(stops.size() + 1, focused, changeOf(page, world, focused)));
            }
        }

        List<Integer> ids = stops.stream().map(s -> s.focused().id()).toList();
        AfterWalk after = json.convertValue(world.evaluate(FINISH, ids), AfterWalk.class);
        return new KeyboardWalk(List.copyOf(stops), ended, loop, framesEntered, after);
    }

    /** Form fields whose visible label is not part of their accessible name. */
    public List<FieldLabel> fieldLabels(Page page) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            world.evaluate(INSTALL);
            return json.convertValue(world.evaluate(FIELD_LABELS), new TypeReference<List<FieldLabel>>() {});
        }
    }

    private Focused current(ProbeWorld world) {
        return json.convertValue(world.evaluate(CURRENT), Focused.class);
    }

    /** Tab until focus is out of this frame; null if it never comes out. */
    private Focused leaveFrame(Page page, ProbeWorld world, Focused frame) {
        for (int i = 0; i < MAX_TABS_IN_FRAME; i++) {
            page.keyboard().press("Tab");
            Focused now = current(world);
            if (!(now.kind().equals("frame") && now.id() == frame.id())) {
                return now;
            }
        }
        return null;
    }

    /**
     * Whether Escape, then Tab, takes focus to something outside the loop: Tab is pressed once
     * more than the loop is long, so focus has gone all the way round if it is still inside.
     */
    private boolean escapes(Page page, ProbeWorld world, List<TabStop> stops, List<Integer> round) {
        Set<Integer> inLoop = round.stream().map(i -> stops.get(i).focused().id()).collect(Collectors.toSet());
        page.keyboard().press("Escape");
        for (int i = 0; i <= round.size(); i++) {
            page.keyboard().press("Tab");
            Focused after = current(world);
            if (after.kind().equals("none") || !inLoop.contains(after.id())) {
                return true;
            }
        }
        return false;
    }

    /** Where the element is after {@code reveal}: its part inside the window, and the window. */
    record Revealed(Rect visible, KeyboardWalk.Size viewport, List<FocusChange.Part> parts) {}

    /**
     * Photographs the element with focus, then without, and compares the two. First it scrolls
     * the element and its outline fully into the window where they fit (what covers it has
     * already been read, where the browser put it).
     */
    private FocusChange changeOf(Page page, ProbeWorld world, Focused focused) {
        if (focused.visible() == null || focused.viewport() == null) {
            return null;
        }
        Revealed revealed = json.convertValue(world.evaluate(REVEAL, MARGIN), Revealed.class);
        Rect visible = revealed.visible();
        if (visible == null) {
            return null;
        }
        double x = Math.max(0, Math.floor(visible.x()) - MARGIN);
        double y = Math.max(0, Math.floor(visible.y()) - MARGIN);
        double right = Math.min(revealed.viewport().width(), Math.ceil(visible.x() + visible.width()) + MARGIN);
        double bottom = Math.min(revealed.viewport().height(), Math.ceil(visible.y() + visible.height()) + MARGIN);
        if (right - x < 1 || bottom - y < 1) {
            return null;
        }
        BufferedImage withFocus = photograph(page, x, y, right - x, bottom - y);
        world.evaluate(BLUR);
        BufferedImage withoutFocus = photograph(page, x, y, right - x, bottom - y);
        world.evaluate(REFOCUS);
        return FocusChange.between(withFocus, withoutFocus, FocusChange.requiredArea(revealed.parts()));
    }

    /** Part of the window: the clip is in CSS pixels from the window's top-left. */
    private static BufferedImage photograph(Page page, double x, double y, double width, double height) {
        byte[] png = page.screenshot(new Page.ScreenshotOptions()
                .setClip(x, y, width, height)
                .setAnimations(ScreenshotAnimations.DISABLED)
                .setCaret(ScreenshotCaret.HIDE));
        try {
            return ImageIO.read(new ByteArrayInputStream(png));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
