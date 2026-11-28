// Turning the files someone opened (chosen, dropped, a folder or a .zip) into pages to show.
// Pure: it takes bytes and returns data, so it runs the same in tests and in the browser.
// Nothing here sends anything anywhere.
//
// A results folder (the layout `probe summary` reads, ResultsFolder.java, as a script running the
// command-line tool once per page writes it) holds, per page:
//   page-001.url  page-001.exit  page-001.json  page-001.err  page-001.jpg
// A single scan run by hand is usually just a report and the screenshot it names.
import { type Decision, isDecisionsFileName, parseDecisionsText } from "./decisions";
import { parseReportText, type Report } from "./report";
import { plural, pluralWord } from "./words";

export interface InputFile {
  /** The path as given: a bare name for chosen files, "folder/name" from a folder or a zip. */
  path: string;
  data: Uint8Array;
}

export interface LoadedPage {
  /** The report file's path without ".json", or the .url file's for a page with no report. */
  key: string;
  report: Report | null;
  /** The screenshot the report names, when it was among the files. */
  screenshot: InputFile | null;
  /** Why the screenshot isn't shown, when the report names one. */
  screenshotProblem: string | null;
  /**
   * The reflow check's screenshot (report.reflow.evidence), when it was among the files. Without
   * it the reflow findings have no crops; nothing else is lost, so no problem is reported.
   */
  reflowScreenshot: InputFile | null;
  /** Why the report couldn't be read. */
  problem: string | null;
  /** For a results folder's pages with no report: the URL and why it wasn't scanned. */
  unscanned: { url: string; exitCode: string; error: string } | null;
}

export interface LoadedSet {
  pages: LoadedPage[];
  /** Things worth saying about the files as a whole, such as files left out. */
  notes: string[];
  /** The decisions file opened with the reports (probe-decisions.json), when there was one and it could be read. */
  decisions: { name: string; decisions: Decision[] } | null;
  /** Why the decisions file opened couldn't be used. */
  decisionsProblem: string | null;
}

/** Largest single file taken out of a zip. Evidence screenshots are capped near 15,000px tall. */
export const MAX_ZIP_ENTRY_BYTES = 100 * 1024 * 1024;
/** Most an error message from a .err file is shown, like the job summary does. */
const MAX_ERROR_CHARS = 300;
const KNOWN_EXTENSIONS = new Set(["json", "jpg", "jpeg", "png", "url", "exit", "err"]);

/**
 * Opens every .zip among the files, keeping the other files as they are. The zip code (fflate)
 * is loaded with the first .zip, not with the page, and unzips off the main thread where the
 * browser can (fflate's async unzip uses workers), so a large zip doesn't freeze the page.
 */
export async function expandZips(files: InputFile[]): Promise<{ files: InputFile[]; notes: string[] }> {
  const out: InputFile[] = [];
  const notes: string[] = [];
  for (const file of files) {
    if (extension(file.path) !== "zip") {
      out.push(file);
      continue;
    }
    const tooBig: string[] = [];
    let entries: Record<string, Uint8Array>;
    try {
      const { unzip } = await import("fflate");
      entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
        unzip(
          file.data,
          {
            filter: (entry) => {
              if (
                entry.name.endsWith("/") ||
                isHiddenPath(entry.name) ||
                !KNOWN_EXTENSIONS.has(extension(entry.name))
              ) {
                return false;
              }
              if (entry.originalSize > MAX_ZIP_ENTRY_BYTES) {
                tooBig.push(entry.name);
                return false;
              }
              return true;
            },
          },
          (error, unzipped) => (error === null ? resolve(unzipped) : reject(error)),
        );
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      notes.push(`${file.path} couldn't be opened as a zip (${detail}).`);
      continue;
    }
    for (const name of tooBig) {
      notes.push(`${name} in ${file.path} is larger than ${MAX_ZIP_ENTRY_BYTES / 1024 / 1024} MB, so it was left out.`);
    }
    const names = Object.keys(entries).sort(byPath);
    if (names.length === 0) {
      notes.push(`${file.path} holds no reports or screenshots.`);
    }
    for (const name of names) {
      const data = entries[name];
      if (data !== undefined) {
        out.push({ path: name, data });
      }
    }
  }
  return { files: out, notes };
}

/** Groups files into pages: each report with its screenshot, and a results folder's unscanned pages. */
export async function buildSet(input: InputFile[]): Promise<LoadedSet> {
  const { files, notes } = await expandZips(input);
  const filesByPath = new Map(files.map((f) => [f.path, f]));
  const used = new Set<string>();
  const pages: LoadedPage[] = [];

  // The decisions file is recognised by its name (probe-decisions.json), never read as a report.
  let decisions: LoadedSet["decisions"] = null;
  let decisionsProblem: string | null = null;
  const decisionFiles = files.filter((f) => isDecisionsFileName(f.path)).sort((a, b) => byPath(a.path, b.path));
  const [decisionFile, ...extraDecisionFiles] = decisionFiles;
  if (decisionFile !== undefined) {
    used.add(decisionFile.path);
    const parsed = parseDecisionsText(decode(decisionFile.data), baseName(decisionFile.path));
    if (parsed.ok) {
      decisions = { name: baseName(decisionFile.path), decisions: parsed.decisions };
    } else {
      decisionsProblem = parsed.message;
    }
  }
  if (extraDecisionFiles.length > 0) {
    notes.push(
      `Only one decisions file is read at a time, so ${extraDecisionFiles.map((f) => f.path).join(", ")} ` +
        `${pluralWord(extraDecisionFiles.length, "was", "were")} left out. ${decisionFile?.path ?? ""} was used.`,
    );
    extraDecisionFiles.forEach((f) => used.add(f.path));
  }

  for (const file of files
    .filter((f) => extension(f.path) === "json" && !isDecisionsFileName(f.path))
    .sort((a, b) => byPath(a.path, b.path))) {
    const key = stripExtension(file.path);
    used.add(file.path);
    const text = decode(file.data);
    const urlFile = filesByPath.get(`${key}.url`);

    // A results folder has an empty .json when a scan failed; its .url, .exit and .err say why.
    if (text.trim() === "" && urlFile !== undefined) {
      continue;
    }
    const parsed = parseReportText(text, baseName(file.path));
    if (!parsed.ok) {
      pages.push({
        key,
        report: null,
        screenshot: null,
        screenshotProblem: null,
        reflowScreenshot: null,
        problem: parsed.message,
        unscanned: null,
      });
      continue;
    }
    const report = parsed.report;
    let screenshot: InputFile | null = null;
    let screenshotProblem: string | null = null;
    if (report.evidence !== null) {
      screenshot = findScreenshot(files, dirName(file.path), report.evidence.file);
      if (screenshot === null) {
        screenshotProblem =
          `The report names its screenshot ${report.evidence.file}, but that file wasn't among the files opened. ` +
          `Open the two together to see where each finding is on the page.`;
      } else {
        used.add(screenshot.path);
      }
    }
    const reflowEvidence = report.reflow?.evidence ?? null;
    const reflowScreenshot =
      reflowEvidence === null ? null : findScreenshot(files, dirName(file.path), reflowEvidence.file);
    if (reflowScreenshot !== null) {
      used.add(reflowScreenshot.path);
    }
    pages.push({ key, report, screenshot, screenshotProblem, reflowScreenshot, problem: null, unscanned: null });
  }

  // A results folder's pages that have no readable report: a .url with an empty or missing .json.
  for (const file of files.filter((f) => extension(f.path) === "url")) {
    const key = stripExtension(file.path);
    used.add(file.path);
    for (const ext of ["exit", "err"]) {
      if (filesByPath.has(`${key}.${ext}`)) used.add(`${key}.${ext}`);
    }
    if (pages.some((p) => p.key === key)) {
      continue;
    }
    const exit = filesByPath.get(`${key}.exit`);
    const err = filesByPath.get(`${key}.err`);
    const exitCode = exit === undefined ? "" : decode(exit.data).trim();
    const errorText = err === undefined ? "" : decode(err.data).trim();
    pages.push({
      key,
      report: null,
      screenshot: null,
      screenshotProblem: null,
      reflowScreenshot: null,
      problem: null,
      unscanned: {
        url: decode(file.data).trim(),
        exitCode: exitCode === "" ? "none recorded" : exitCode,
        error:
          errorText === ""
            ? "No error message was recorded."
            : errorText.length > MAX_ERROR_CHARS
              ? `${errorText.slice(0, MAX_ERROR_CHARS)}…`
              : errorText,
      },
    });
  }
  pages.sort((a, b) => byPath(a.key, b.key));

  const ignored = files.filter((f) => !used.has(f.path)).map((f) => f.path);
  if (ignored.length > 0) {
    notes.push(`Left out ${plural(ignored.length, "file", "files")} that no report names: ${ignored.join(", ")}.`);
  }
  // A decisions file on its own is fine: it applies to the reports already open.
  if (pages.length === 0 && decisionFile === undefined) {
    notes.push(
      "No WCAG Checker reports were found. Open the .json report (and its screenshot), a folder of them, or a .zip of them.",
    );
  }
  if (decisionsProblem !== null) {
    notes.push(`${decisionsProblem} The decisions in it aren't shown; fix the file and open it again.`);
  }
  return { pages, notes, decisions, decisionsProblem };
}

/** The screenshot next to the report, or failing that, any file with that name. */
function findScreenshot(files: InputFile[], dir: string, name: string): InputFile | null {
  const besideReport = files.find((f) => f.path === (dir === "" ? name : `${dir}/${name}`));
  return besideReport ?? files.find((f) => baseName(f.path) === name) ?? null;
}

function decode(data: Uint8Array): string {
  return new TextDecoder("utf-8").decode(data);
}

function extension(path: string): string {
  const name = baseName(path);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

function stripExtension(path: string): string {
  const dot = path.lastIndexOf(".");
  return dot <= path.lastIndexOf("/") ? path : path.slice(0, dot);
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function dirName(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/** macOS adds __MACOSX/ and ._name files to zips; dotfiles are never reports. */
function isHiddenPath(path: string): boolean {
  return path.split("/").some((part) => part.startsWith(".") || part === "__MACOSX");
}

/** Path order with numbers compared as numbers, so page-2 comes before page-10. */
function byPath(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true });
}
