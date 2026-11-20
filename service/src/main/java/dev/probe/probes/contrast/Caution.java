package dev.probe.probes.contrast;

import com.fasterxml.jackson.annotation.JsonProperty;

/** A reason to treat a measured ratio with care. The measurement is still reported. */
public enum Caution {
    /**
     * A translucent ancestor also contains a background behind the text. Folding opacity into
     * the ink then fades that background twice, so the ratio is an approximation.
     */
    @JsonProperty("opacity-group-ground") OPACITY_GROUP_GROUND,
    /** The ground varies behind the text (gradient, image, overlap); the worst pixel is reported. */
    @JsonProperty("non-uniform-ground") NON_UNIFORM_GROUND
}
