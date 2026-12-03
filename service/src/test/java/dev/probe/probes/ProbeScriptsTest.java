package dev.probe.probes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.probe.probes.axe.AxeProbe;
import java.io.InputStream;
import java.util.Arrays;
import org.junit.jupiter.api.Test;

/**
 * A vendored script runs only if its bytes have the pinned SHA-512, checked when it is loaded:
 * the image is built with the tests skipped, so a test alone would let a changed file ship.
 */
class ProbeScriptsTest {

    private static final String AXE = "axe-core/axe.min.js";
    private static final String AXE_PATH = "probes/vendor/" + AXE;

    private static byte[] axeBytes() throws Exception {
        try (InputStream in = ProbeScriptsTest.class.getClassLoader().getResourceAsStream(AXE_PATH)) {
            assertThat(in).as("axe.min.js on the classpath").isNotNull();
            return in.readAllBytes();
        }
    }

    @Test
    void theVendoredFileWithItsPinnedHashLoads() {
        assertThat(ProbeScripts.vendored(AXE, AxeProbe.AXE_SHA512)).contains("axe v" + AxeProbe.AXE_VERSION);
    }

    @Test
    void aTamperedCopyIsRefused() throws Exception {
        byte[] tampered = axeBytes();
        // One byte changed, as an edit or a bad merge would: the file still runs, and does something else.
        tampered[tampered.length / 2] ^= 1;

        assertThatThrownBy(() -> ProbeScripts.verified(AXE_PATH, tampered, AxeProbe.AXE_SHA512))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(AXE_PATH)
                .hasMessageContaining("SHA-512")
                .hasMessageContaining(AxeProbe.AXE_SHA512);
    }

    @Test
    void aCopyWithABytePutOnTheEndIsRefused() throws Exception {
        byte[] real = axeBytes();
        byte[] longer = Arrays.copyOf(real, real.length + 1);
        longer[real.length] = '\n';

        assertThatThrownBy(() -> ProbeScripts.verified(AXE_PATH, longer, AxeProbe.AXE_SHA512))
                .isInstanceOf(IllegalStateException.class);
    }

    /** The same check through the public way in, with a pin the real file doesn't have. */
    @Test
    void aFileThatIsNotThePinnedOneIsRefused() {
        String otherPin = "0".repeat(128);

        assertThatThrownBy(() -> ProbeScripts.vendored(AXE, otherPin))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(AXE_PATH);
    }
}
