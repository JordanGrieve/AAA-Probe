package dev.probe.probes.interaction;

import java.util.List;

/**
 * What pressing Tab through a page found, as {@link InteractionProbe#walk} reports it.
 *
 * @param stops every element Tab reached, in order, each once
 * @param ended why the walk stopped
 * @param loop when {@code ended} is {@link Ended#TRAPPED}: the stops focus went round and round
 *     (indices into {@code stops}); empty otherwise
 * @param framesEntered frames Tab went into; what is inside them is not checked
 * @param afterWalk what was looked at once the walk was over
 */
public record KeyboardWalk(List<TabStop> stops, Ended ended, List<Integer> loop, int framesEntered, AfterWalk afterWalk) {

    public enum Ended {
        /** Tab went past the last stop, back to the page itself. */
        END_OF_PAGE,
        /** Tab reached nothing at all. */
        NO_STOPS,
        /** {@link InteractionProbe#MAX_STOPS} stops were checked; the rest of the page was not walked. */
        STOP_LIMIT,
        /** The walk ran out of time ({@link InteractionProbe#WALK_TIME}); the rest of the page was not walked. */
        TIME_LIMIT,
        /** Focus went round a few elements and Tab, or Escape then Tab, could not move it on. */
        TRAPPED
    }

    /**
     * One element Tab reached.
     *
     * @param index its place in tab order, from 1
     * @param focused the element, as the page described it while it had focus
     * @param change what taking focus changed on screen; null for a frame, or an element with no
     *     part inside the window
     */
    public record TabStop(int index, Focused focused, FocusChange change) {}

    /**
     * The element with focus, as probes/interaction.js describes it.
     *
     * @param kind "element", "frame" (focus went into a frame) or "none" (back to the page)
     * @param id the probe's own number for the element, the same each time focus returns to it
     * @param name its accessible name, from Chromium's accessibility tree
     * @param role its role, from the same tree
     * @param tabindex its tabindex when that is above 0, otherwise 0
     * @param modal whether it is inside a modal dialog
     * @param box its border box, in CSS pixels from the window's top-left; null for a frame
     * @param pageTop where its top is on the page, scrolled to the top
     * @param pinned whether it is fixed or sticky (or inside something that is), so its place on
     *     the page depends on the scroll
     * @param viewport the window's size without scrollbars; null for a frame
     * @param visible the part of {@code box} inside the window; null when none is
     * @param cover what covers each line's piece of it inside the window; null for a frame
     * @param browserRing whether its focus indicator is the ring the browser draws itself
     *     ({@code outline-style: auto}), whose look the browser decides
     */
    public record Focused(String kind, int id, String selector, String html, String name, String role, int tabindex,
            boolean modal, Rect box, double pageTop, boolean pinned, Size viewport, Rect visible, Cover cover,
            boolean browserRing) {}

    public record Rect(double x, double y, double width, double height) {}

    public record Size(double width, double height) {}

    /**
     * Points tested across each line's piece of the element inside the window (one piece unless it is
     * an inline element that wraps).
     *
     * @param sampled points where something answered
     * @param covered points where something other than the element (or what it sits inside) answered
     * @param coveredBy what covered the first such point: its fixed or sticky ancestor (a header,
     *     a banner) when it has one, otherwise itself; null when nothing did
     */
    public record Cover(int sampled, int covered, String coveredBy) {}

    /**
     * @param pointerOnly elements with their own pointer cursor that Tab never reached, and with
     *     nothing inside them that it did; at most 25
     * @param tabindexes every shown element with a tabindex above 0
     * @param skipLink the first in-page link among the first three stops; null when there is none
     */
    public record AfterWalk(List<Element> pointerOnly, List<Tabindexed> tabindexes, SkipLink skipLink) {}

    public record Element(String selector, String html, String name, String role) {}

    public record Tabindexed(String selector, String html, String name, int tabindex) {}

    /**
     * @param href the link's href as written, starting with #
     * @param targetFound whether an element with that id (or name) exists
     * @param targetShown whether it is rendered
     */
    public record SkipLink(String selector, String html, String name, String href, boolean targetFound,
            boolean targetShown) {}
}
