package dev.probe.probes.contrast;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Why WCAG does not require contrast for this text. Exempt text is still measured and kept,
 * with its reason, rather than dropped.
 */
public enum Exemption {
    /** Text in a disabled or aria-disabled control (1.4.3 and 1.4.6 exception). */
    @JsonProperty("inactive-control") INACTIVE_CONTROL
}
