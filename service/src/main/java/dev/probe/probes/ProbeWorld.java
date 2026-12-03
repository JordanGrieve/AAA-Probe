package dev.probe.probes;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.microsoft.playwright.CDPSession;
import com.microsoft.playwright.Frame;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.PlaywrightException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import tools.jackson.databind.json.JsonMapper;

/**
 * A JavaScript world of Probe's own in one frame of a page, where Probe's probes and axe-core
 * run out of reach of the page's own scripts.
 *
 * <p>Why: Playwright's {@code page.evaluate} runs in the page's own world, the one its scripts
 * run in. There a page can put a fake probe where Probe installs its own, or replace the
 * browser functions the probes call (getComputedStyle, getAttribute, a canvas's getImageData)
 * with ones that lie, and so make its own report say nothing is wrong. pages/tamper.html does
 * both; PageAuditTamperTest holds the line.
 *
 * <p>How: Chromium can give a frame more than one JavaScript world. The worlds share the page
 * itself (its elements, styles, layout and what is on screen), but each has its own global
 * variables and its own copy of every built-in function and prototype, so what a page's script
 * changes in its world is not changed in another. Browser extensions' content scripts run this
 * way. Playwright for Java doesn't offer these worlds, so this class asks Chromium itself, over
 * the DevTools protocol (CDP, the protocol Playwright uses underneath): Page.createIsolatedWorld
 * makes the world, and Runtime.callFunctionOn runs a function in it.
 *
 * <p>Arguments and results cross as JSON text, written and read by the world's own JSON, which
 * the page can't reach. So undefined, NaN and Infinity come back as null (a property that is
 * undefined is left out), and an element comes back as an empty map: only {@link #frame} takes
 * an element, to find the frame it shows. A script error is thrown as a
 * {@link PlaywrightException} with the error's message, as page.evaluate does.
 *
 * <p>Open one for a piece of work and close it after, with try-with-resources (which closes it
 * even when the work throws): {@code try (ProbeWorld world = ProbeWorld.open(page)) { ... }}.
 * What the scripts keep between calls, such as an installed probe and the styles it must put
 * back, lives in that world, so one piece of work uses one world throughout. Closing it ends the
 * DevTools sessions it opened; the worlds themselves end with the page.
 */
public final class ProbeWorld implements AutoCloseable {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final Sessions sessions;
    private final Session session;
    private final String frameId;

    private ProbeWorld(Sessions sessions, Session session, String frameId) {
        this.sessions = sessions;
        this.session = session;
        this.frameId = frameId;
    }

    /** Probe's world in the page's top frame. */
    public static ProbeWorld open(Page page) {
        Sessions sessions = new Sessions(page);
        try {
            Session session = sessions.add(page.context().newCDPSession(page));
            return new ProbeWorld(sessions, session, session.topFrameId());
        } catch (RuntimeException e) {
            sessions.close();
            throw e;
        }
    }

    /**
     * Runs a function expression, such as {@code () => document.title}, with no argument, and
     * returns what it returns (or what its promise resolves to) as plain Java values: Map, List,
     * String, Integer, Long, Double, Boolean or null.
     */
    public Object evaluate(String function) {
        return valueOf(call("async function () {\nreturn JSON.stringify(await (\n" + function + "\n)());\n}",
                new JsonArray(), true));
    }

    /** {@link #evaluate(String)} with one argument, sent as JSON: null arrives as null. */
    public Object evaluate(String function, Object arg) {
        return valueOf(call("async function (json) {\nreturn JSON.stringify(await (\n" + function + "\n)(JSON.parse(json)));\n}",
                argument(arg), true));
    }

    /**
     * Probe's world in the frame of an iframe (or frame) element, which {@code function} finds
     * and returns. Empty when it returns no element, an element that shows no frame, or a frame
     * whose document can't be reached. A frame that runs in a process of its own (Chromium may
     * give one to a frame from another site) takes a DevTools session of its own: that is opened
     * here, and closed with this world.
     */
    public Optional<ProbeWorld> frame(String function, Object arg) {
        // Returned by reference: Java gets an id for the element, which Chromium keeps until the
        // session is closed.
        JsonObject element = call("async function (json) {\nreturn await (\n" + function + "\n)(JSON.parse(json));\n}",
                argument(arg), false);
        String objectId = string(element, "objectId");
        if (objectId == null || !"node".equals(string(element, "subtype"))) {
            return Optional.empty();
        }
        JsonObject described = session.cdp.send("DOM.describeNode", object("objectId", objectId));
        // The id of the frame an iframe element shows, the same id whichever process runs it.
        String child = string(described.getAsJsonObject("node"), "frameId");
        if (child == null) {
            return Optional.empty();
        }
        Session reaching = session.frameIds().contains(child) ? session : sessions.ownSessionOf(child);
        return reaching == null ? Optional.empty() : Optional.of(new ProbeWorld(sessions, reaching, child));
    }

    /**
     * Ends every DevTools session this world and the worlds of its frames opened. Closing any of
     * them closes them all.
     */
    @Override
    public void close() {
        sessions.close();
    }

    /** Runs the function declaration in this world and returns Chromium's description of its result. */
    private JsonObject call(String declaration, JsonArray arguments, boolean byValue) {
        JsonObject params = new JsonObject();
        params.addProperty("functionDeclaration", declaration);
        params.add("arguments", arguments);
        params.addProperty("returnByValue", byValue);
        params.addProperty("awaitPromise", true);
        String world = session.world(frameId);
        JsonObject answer;
        try {
            answer = session.callIn(world, params);
        } catch (PlaywrightException e) {
            String now;
            try {
                now = session.remake(frameId);
            } catch (PlaywrightException again) {
                e.addSuppressed(again);
                throw e;
            }
            if (now.equals(world)) {
                throw e;
            }
            // The world is a new one: the frame has a new document (it navigated or reloaded, maybe
            // during the call), and the old world went with the old document, with whatever the
            // call did there. Run it once more, in the new world.
            answer = session.callIn(now, params);
        }
        JsonObject thrown = answer.getAsJsonObject("exceptionDetails");
        if (thrown != null) {
            throw new PlaywrightException(messageOf(thrown));
        }
        return answer.getAsJsonObject("result");
    }

    /** The error's own text ("TypeError: ..." and its stack) when it is an Error, else what was thrown. */
    private static String messageOf(JsonObject thrown) {
        JsonObject exception = thrown.getAsJsonObject("exception");
        if (exception != null) {
            String description = string(exception, "description");
            if (description != null) {
                return description;
            }
            JsonElement value = exception.get("value");
            if (value != null && !value.isJsonNull()) {
                return "Uncaught " + value;
            }
        }
        String text = string(thrown, "text");
        return text == null ? "The script failed" : text;
    }

    private static JsonArray argument(Object arg) {
        JsonArray arguments = new JsonArray();
        arguments.add(object("value", JSON.writeValueAsString(arg)));
        return arguments;
    }

    /** A result sent by value: the JSON text the world wrote, read back, or null for undefined. */
    private static Object valueOf(JsonObject result) {
        String json = string(result, "value");
        return json == null ? null : JSON.readValue(json, Object.class);
    }

    private static JsonObject object(String name, String value) {
        JsonObject object = new JsonObject();
        object.addProperty(name, value);
        return object;
    }

    /** A string property, or null when it is missing or null. */
    private static String string(JsonObject object, String name) {
        JsonElement value = object == null ? null : object.get(name);
        return value == null || value.isJsonNull() ? null : value.getAsString();
    }

    /**
     * One DevTools session, and Probe's world in each frame it reaches. A session reaches the
     * frames that run in one process: the page's top frame and every frame in its process, or a
     * frame in a process of its own and the frames in that one.
     */
    private static final class Session {

        final CDPSession cdp;
        private final String worldName;
        private boolean listening;
        /**
         * Probe's world in each frame, by frame id, as Chromium reports them: the world's context's
         * unique id, which Chromium never gives to another context, whichever process runs it.
         * A context's plain number can be reused in another process: after a frame moves to
         * another process (a navigation to another site), a number kept from before could name one
         * of the page's own contexts, and running a probe there is what this class prevents.
         */
        private final Map<String, String> worlds = new HashMap<>();

        Session(CDPSession cdp, String worldName) {
            this.cdp = cdp;
            this.worldName = worldName;
        }

        /** Probe's world in this frame, as last reported, or made now if none has been. */
        String world(String frameId) {
            String world = worlds.get(frameId);
            return world == null ? remake(frameId) : world;
        }

        /**
         * Asks Chromium for Probe's world in this frame's current document. It is the world it
         * had unless the frame has a new document, where Chromium makes a new one.
         */
        String remake(String frameId) {
            listen();
            JsonObject params = object("frameId", frameId);
            params.addProperty("worldName", worldName);
            // Not granted universal access: the world can reach what the page's origin can, no more.
            cdp.send("Page.createIsolatedWorld", params);
            // Chromium reports a new context before it answers, so a new world is known by now.
            String world = worlds.get(frameId);
            if (world == null) {
                throw new PlaywrightException("Chromium reported no world for Probe in frame " + frameId);
            }
            return world;
        }

        JsonObject callIn(String world, JsonObject params) {
            params.addProperty("uniqueContextId", world);
            return cdp.send("Runtime.callFunctionOn", params);
        }

        String topFrameId() {
            return cdp.send("Page.getFrameTree").getAsJsonObject("frameTree").getAsJsonObject("frame").get("id").getAsString();
        }

        /** Every frame this session reaches. */
        Set<String> frameIds() {
            Set<String> ids = new HashSet<>();
            addFrames(cdp.send("Page.getFrameTree").getAsJsonObject("frameTree"), ids);
            return ids;
        }

        private static void addFrames(JsonObject tree, Set<String> ids) {
            ids.add(tree.getAsJsonObject("frame").get("id").getAsString());
            JsonArray children = tree.getAsJsonArray("childFrames");
            if (children != null) {
                children.forEach(child -> addFrames(child.getAsJsonObject(), ids));
            }
        }

        /**
         * Asks Chromium to report every context in this session's frames as it is made and as it
         * ends, which is how the worlds above stay current. Only Probe's worlds are kept: they
         * carry a name nothing else uses.
         */
        private void listen() {
            if (listening) {
                return;
            }
            cdp.on("Runtime.executionContextCreated", event -> {
                JsonObject context = event.getAsJsonObject("context");
                JsonObject about = context.getAsJsonObject("auxData");
                String frame = string(about, "frameId");
                if (worldName.equals(string(context, "name")) && frame != null) {
                    worlds.put(frame, string(context, "uniqueId"));
                }
            });
            cdp.on("Runtime.executionContextDestroyed", event -> {
                String ended = string(event, "executionContextUniqueId");
                worlds.values().removeIf(world -> world.equals(ended));
            });
            cdp.on("Runtime.executionContextsCleared", event -> worlds.clear());
            cdp.send("Runtime.enable");
            listening = true;
        }
    }

    /** The DevTools sessions one page's worlds use, so they can be closed together. */
    private static final class Sessions {

        private final Page page;
        /** Made up once for these worlds, so no other session's world is taken for one of them. */
        private final String worldName = "probe-" + UUID.randomUUID();
        private final List<Session> opened = new ArrayList<>();
        /** Frames from another site with a session here, by frame id. */
        private final Map<String, Session> ownSessions = new HashMap<>();
        /** Frames already asked for a session of their own. */
        private final Set<Frame> asked = new HashSet<>();

        Sessions(Page page) {
            this.page = page;
        }

        Session add(CDPSession cdp) {
            Session session = new Session(cdp, worldName);
            opened.add(session);
            return session;
        }

        /**
         * The session of the frame with this id when it runs in a process of its own, or null.
         * Playwright opens a session for a Frame, not for an id, so each frame not asked before
         * is asked once, and its session says which frame it reaches.
         */
        Session ownSessionOf(String frameId) {
            Session known = ownSessions.get(frameId);
            if (known != null) {
                return known;
            }
            for (Frame frame : page.frames()) {
                if (frame == page.mainFrame() || !asked.add(frame)) {
                    continue;
                }
                CDPSession cdp;
                try {
                    cdp = page.context().newCDPSession(frame);
                } catch (PlaywrightException e) {
                    // Playwright refuses a frame that runs in its parent's process: it is reached
                    // through its parent's session, so there is nothing to open for it.
                    continue;
                }
                Session session = add(cdp);
                String id;
                try {
                    id = session.topFrameId();
                } catch (PlaywrightException e) {
                    // That frame went away in between (its iframe was removed). If it was the one
                    // looked for, there is nothing left to reach; if not, the frames after it
                    // may still hold it.
                    continue;
                }
                ownSessions.put(id, session);
                if (id.equals(frameId)) {
                    return session;
                }
            }
            return ownSessions.get(frameId);
        }

        void close() {
            for (Session session : opened) {
                try {
                    session.cdp.detach();
                } catch (PlaywrightException e) {
                    // Its frame or page has gone, and the session with it: there is nothing left
                    // to end. A browser that has gone fails the next call to it instead.
                }
            }
            opened.clear();
            ownSessions.clear();
        }
    }
}
