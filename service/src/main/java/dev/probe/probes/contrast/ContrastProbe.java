package dev.probe.probes.contrast;

import com.microsoft.playwright.Page;
import dev.probe.probes.ProbeScripts;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Runs probes/contrast.js in a loaded page and converts its result into Java records. */
@Component
public class ContrastProbe {

    private final String call;
    private final JsonMapper json;

    /** Spring passes in the JsonMapper that Spring Boot configures for Jackson. */
    public ContrastProbe(JsonMapper json) {
        this.json = json;
        this.call = ProbeScripts.call("contrast.js");
    }

    public InkReport measureInk(Page page) {
        // evaluate returns plain Java maps, lists, strings and numbers.
        // convertValue maps them onto the records, field by field.
        Object raw = page.evaluate(call);
        return json.convertValue(raw, InkReport.class);
    }
}
