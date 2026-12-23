package dev.probe.probes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.google.gson.JsonObject;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.CDPSession;
import com.microsoft.playwright.Frame;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.PlaywrightException;
import com.microsoft.playwright.options.CDPEvent;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;

/**
 * Finding the DevTools session of a frame that runs in a process of its own, while another
 * frame is removed during the lookup.
 *
 * <p>That needs a frame removed between two DevTools calls, which a real browser can't be made
 * to do on cue. So the page, its frames and their sessions here are stand-ins: each session
 * answers the few calls {@link ProbeWorld} makes, and the session of a removed frame fails every
 * call, as Chromium's does once the frame has gone. {@link ProbeWorldTest} covers real frames.
 */
class ProbeWorldFrameLookupTest {

    private static final String WANTED = "wanted-frame";

    @Test
    void aFrameRemovedDuringTheLookupIsSkippedAndTheOneAskedForIsFound() {
        StandIn top = StandIn.of("top-frame");
        StandIn removed = StandIn.removed();
        StandIn wanted = StandIn.of(WANTED);
        StandIn after = StandIn.of("after-frame");
        Page page = pageWith(top, removed, wanted, after);

        try (ProbeWorld world = ProbeWorld.open(page)) {
            Optional<ProbeWorld> frame = world.frame("() => document.querySelector('iframe')", null);

            assertThat(frame).as("the frame asked for, past the removed one").isPresent();
            assertThat(frame.get().evaluate("() => 'which frame?'"))
                    .as("the script ran in the frame asked for").isEqualTo(WANTED);
        }
        assertThat(after.calls).as("no session opened past the frame asked for").isEmpty();
        assertThat(removed.detached).as("the removed frame's session is still closed").isTrue();
        assertThat(wanted.detached).isTrue();
    }

    @Test
    void theFrameAskedForRemovedDuringTheLookupHasNoWorld() {
        StandIn top = StandIn.of("top-frame");
        StandIn wanted = StandIn.removed();
        Page page = pageWith(top, wanted);

        try (ProbeWorld world = ProbeWorld.open(page)) {
            assertThat(world.frame("() => document.querySelector('iframe')", null)).isEmpty();
        }
        assertThat(wanted.detached).isTrue();
    }

    /**
     * A page whose top frame has the session {@code top}, with an iframe showing the frame
     * {@value #WANTED}, and the frames from another site that run in processes of their own, in
     * the order the page lists them.
     */
    private static Page pageWith(StandIn top, StandIn... ownProcesses) {
        Page page = mock(Page.class);
        BrowserContext context = mock(BrowserContext.class);
        Frame main = mock(Frame.class);
        when(page.context()).thenReturn(context);
        when(page.mainFrame()).thenReturn(main);
        when(context.newCDPSession(page)).thenReturn(top);
        List<Frame> frames = new ArrayList<>(List.of(main));
        for (StandIn session : ownProcesses) {
            Frame frame = mock(Frame.class);
            when(context.newCDPSession(frame)).thenReturn(session);
            frames.add(frame);
        }
        when(page.frames()).thenReturn(frames);
        return page;
    }

    /**
     * The DevTools session of one frame, answering the calls ProbeWorld makes. An element it is
     * asked for is an iframe showing {@value #WANTED}, and a script run in Probe's world in it
     * returns the id of its frame, so a test can tell which session ran it.
     */
    private static final class StandIn implements CDPSession {

        /** Null once the frame has been removed. */
        private final String frameId;
        private final List<Consumer<JsonObject>> contextCreated = new ArrayList<>();
        private String world;
        final List<String> calls = new ArrayList<>();
        boolean detached;

        private StandIn(String frameId) {
            this.frameId = frameId;
        }

        static StandIn of(String frameId) {
            return new StandIn(frameId);
        }

        /** The session of a frame removed after its session was opened. */
        static StandIn removed() {
            return new StandIn(null);
        }

        /**
         * Since Playwright 1.65 this is the one {@code send} to implement: the two-argument form
         * ProbeWorld calls is a default method that passes no options on to it.
         */
        @Override
        public JsonObject send(String method, JsonObject args, CDPSession.SendOptions options) {
            calls.add(method);
            if (frameId == null) {
                throw new PlaywrightException("Protocol error (" + method + "): Target closed");
            }
            return switch (method) {
                case "Page.getFrameTree" -> object("frameTree", object("frame", text("id", frameId)));
                case "Runtime.enable" -> new JsonObject();
                case "Page.createIsolatedWorld" -> makeWorld(args.get("worldName").getAsString());
                case "Runtime.callFunctionOn" -> callFunctionOn(args);
                case "DOM.describeNode" -> object("node", text("frameId", WANTED));
                default -> throw new IllegalArgumentException("Not a call this stand-in answers: " + method);
            };
        }

        /** Reports the new world the way Chromium does, before answering. */
        private JsonObject makeWorld(String name) {
            world = frameId + "-world";
            JsonObject context = text("name", name);
            context.addProperty("uniqueId", world);
            context.add("auxData", text("frameId", frameId));
            contextCreated.forEach(handler -> handler.accept(object("context", context)));
            return new JsonObject();
        }

        private JsonObject callFunctionOn(JsonObject args) {
            if (world == null || !world.equals(args.get("uniqueContextId").getAsString())) {
                throw new IllegalStateException("A script was sent somewhere other than Probe's world");
            }
            if (args.get("returnByValue").getAsBoolean()) {
                // What the world sends back is the JSON text of the result.
                return object("result", text("value", "\"" + frameId + "\""));
            }
            JsonObject element = text("subtype", "node");
            element.addProperty("objectId", "the-iframe");
            return object("result", element);
        }

        @Override
        public void on(String event, Consumer<JsonObject> handler) {
            if ("Runtime.executionContextCreated".equals(event)) {
                contextCreated.add(handler);
            }
        }

        @Override
        public void off(String event, Consumer<JsonObject> handler) {
            contextCreated.remove(handler);
        }

        @Override
        public void detach() {
            detached = true;
        }

        @Override
        public void onClose(Consumer<CDPSession> handler) {
        }

        @Override
        public void offClose(Consumer<CDPSession> handler) {
        }

        /** New in Playwright 1.66. ProbeWorld listens for events by name, with {@code on}, not to all. */
        @Override
        public void onEvent(Consumer<CDPEvent> handler) {
        }

        @Override
        public void offEvent(Consumer<CDPEvent> handler) {
        }

        private static JsonObject object(String name, JsonObject value) {
            JsonObject object = new JsonObject();
            object.add(name, value);
            return object;
        }

        private static JsonObject text(String name, String value) {
            JsonObject object = new JsonObject();
            object.addProperty(name, value);
            return object;
        }
    }
}
