package dev.probe.summary;

import dev.probe.audit.AuditReport;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * A folder of scanned pages, filled one page at a time by a script that runs the CLI once per page
 * (Probe's own CI does it in .github/scripts/self-audit.sh). Each page gets these
 * files with the same name and a running number, so they sort in scan order:
 * <pre>
 *   page-001.url    the URL, as the user gave it
 *   page-001.exit   the CLI's exit code
 *   page-001.json   the CLI's stdout: the report (empty if the scan failed)
 *   page-001.err    the CLI's stderr: why it failed, if it did
 *   page-001.jpg    the evidence screenshot (--screenshot), named in the report; not read here
 *   page-001-320.jpg  the reflow check's screenshot, 320 pixels wide, named in the report
 * </pre>
 * Pages are found by their .url file, so the screenshots and any other file are passed over.
 * A separate process per page means a page that hangs is stopped without losing the others.
 * This class is the one place that layout is defined; the scripts only write it.
 */
public final class ResultsFolder {

    static final String URL = ".url";
    static final String EXIT = ".exit";
    static final String JSON = ".json";
    static final String ERR = ".err";
    /** Stands in for an exit code that was never written. */
    static final int NOT_FINISHED = -1;
    /** Enough to name the problem without pasting a whole stack trace into a summary. */
    private static final int MAX_ERROR_CHARS = 300;

    private ResultsFolder() {}

    public static List<PageOutcome> read(Path folder, JsonMapper json) {
        List<PageOutcome> pages = new ArrayList<>();
        for (Path urlFile : urlFiles(folder)) {
            String name = urlFile.getFileName().toString();
            String base = name.substring(0, name.length() - URL.length());
            pages.add(readPage(folder, base, json));
        }
        return pages;
    }

    private static List<Path> urlFiles(Path folder) {
        // try-with-resources closes the directory listing when done, like the browser in PageLoader.
        try (Stream<Path> files = Files.list(folder)) {
            return files.filter(p -> p.getFileName().toString().endsWith(URL)).sorted().toList();
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot list " + folder, e);
        }
    }

    private static PageOutcome readPage(Path folder, String base, JsonMapper json) {
        String url = text(folder.resolve(base + URL)).strip();
        String exitText = text(folder.resolve(base + EXIT)).strip();
        String report = text(folder.resolve(base + JSON));
        String stderr = text(folder.resolve(base + ERR));
        if (!exitText.matches("-?[0-9]+")) {
            return new PageOutcome(url, NOT_FINISHED, Optional.empty(), "The scan did not finish (no exit code was recorded).");
        }
        int exitCode = Integer.parseInt(exitText);

        if (exitCode == 0 && !report.isBlank()) {
            try {
                return new PageOutcome(url, exitCode, Optional.of(json.readValue(report, AuditReport.class)), "");
            } catch (JacksonException e) {
                return new PageOutcome(url, exitCode, Optional.empty(),
                        "The report could not be read: " + firstLine(e.getOriginalMessage()));
            }
        }
        String error = stderr.isBlank() ? "The scan exited with code " + exitCode + " and no message." : shorten(stderr);
        return new PageOutcome(url, exitCode, Optional.empty(), error);
    }

    /** A missing file reads as empty: the script may have been stopped before writing it. */
    private static String text(Path file) {
        if (!Files.exists(file)) {
            return "";
        }
        try {
            return Files.readString(file, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read " + file, e);
        }
    }

    private static String shorten(String stderr) {
        String oneLine = String.join(" ", stderr.strip().lines().map(String::strip).filter(l -> !l.isEmpty()).toList());
        return oneLine.length() <= MAX_ERROR_CHARS ? oneLine : oneLine.substring(0, MAX_ERROR_CHARS) + "…";
    }

    private static String firstLine(String message) {
        return message == null ? "unknown error" : message.lines().findFirst().orElse("unknown error");
    }
}
