// Reading a report file into the generated types, with the one runtime check the viewer
// needs: that the file is a Probe report in the shape this viewer was built for.
//
// The types come from schema/report.schema.json (npm run types), so a field renamed in the
// schema breaks `npm run typecheck` wherever this code uses it.
import type { ProbeReport } from "@/generated/report";

export type {
  Axe,
  ContrastFinding,
  ContrastGroup,
  Evidence,
  FixGroup,
  HumanReview,
  Interaction,
  Keyboard,
  NotTested,
  ProbeReport as Report,
  Reflow,
  Structure,
  Heading,
  Landmark,
  Images,
  RuleFinding,
  TabStop,
} from "@/generated/report";

/** The report shape this viewer reads. Typed from the schema's const, so a bump there fails the type check here. */
export const SUPPORTED_SCHEMA_VERSION: ProbeReport["schemaVersion"] = 5;

/**
 * The oldest format this viewer still opens. Format 1 had no keyboard and voice checks and called a
 * fix group's rule axeRule; format 2 had no reflow check; format 3 no page structure check; format 4
 * no alt text alerts. Each is brought up to format 5 as it is read (fromFormat1 to fromFormat4).
 */
export const OLDEST_SCHEMA_VERSION = 1;

/** Every top-level field the schema requires. The type below fails to compile if the schema gains one that is missing here. */
const TOP_LEVEL_FIELDS = [
  "schemaVersion",
  "notice",
  "tool",
  "target",
  "conditions",
  "summary",
  "failed",
  "needsHuman",
  "exempt",
  "notTested",
  "limitations",
  "axe",
  "interaction",
  "reflow",
  "structure",
  "images",
  "fixGroups",
  "evidence",
  "coverage",
] as const satisfies readonly (keyof ProbeReport)[];

type MissingFromList = Exclude<keyof ProbeReport, (typeof TOP_LEVEL_FIELDS)[number]>;
// If this line fails to compile, add the new field(s) named in the error to TOP_LEVEL_FIELDS.
const everyFieldListed: [MissingFromList] extends [never] ? true : MissingFromList = true;
void everyFieldListed;

const LIST_FIELDS = ["failed", "needsHuman", "exempt", "notTested", "limitations", "fixGroups"] as const;

export type ParseResult =
  | { ok: true; report: ProbeReport }
  | { ok: false; message: string };

/** Parses a report file's text. `fileName` only appears in messages. */
export function parseReportText(text: string, fileName: string): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `${fileName} isn't valid JSON, so it can't be read as a report (${detail}).` };
  }
  return checkReport(value, fileName);
}

/** Checks a parsed value is a report this viewer can show. */
export function checkReport(value: unknown, fileName: string): ParseResult {
  if (!isObject(value)) {
    return { ok: false, message: notAReport(fileName) };
  }
  const madeByProbe = isObject(value.tool) && value.tool.name === "probe";
  const version = value.schemaVersion;

  if (version === undefined) {
    return {
      ok: false,
      message: madeByProbe
        ? `${fileName} was made by an older version of WCAG Checker, from before reports carried a format version. ` +
          `This viewer reads format ${SUPPORTED_SCHEMA_VERSION}. Scan the page again with a newer version of WCAG Checker.`
        : notAReport(fileName),
    };
  }
  if (typeof version !== "number" || !Number.isInteger(version)) {
    return { ok: false, message: notAReport(fileName) };
  }
  if (version > SUPPORTED_SCHEMA_VERSION) {
    return {
      ok: false,
      message:
        `This report was made by a newer version of WCAG Checker (report format ${version}). This viewer reads format ` +
        `${SUPPORTED_SCHEMA_VERSION}, so it won't guess at what changed. Open ${fileName} with a newer version of the viewer.`,
    };
  }
  if (version < OLDEST_SCHEMA_VERSION) {
    return {
      ok: false,
      message:
        `This report was made by an older version of WCAG Checker (report format ${version}). This viewer reads formats ` +
        `${OLDEST_SCHEMA_VERSION} to ${SUPPORTED_SCHEMA_VERSION}. Scan the page again with a newer version of WCAG Checker to open ${fileName} here.`,
    };
  }
  if (version === 1) {
    fromFormat1(value);
  }
  if (version <= 2) {
    fromFormat2(value);
  }
  if (version <= 3) {
    fromFormat3(value);
  }
  if (version <= 4) {
    fromFormat4(value);
  }

  const missing = TOP_LEVEL_FIELDS.filter((field) => !(field in value));
  if (missing.length > 0) {
    return {
      ok: false,
      message: `${fileName} says it is report format ${version}, but it is missing ${missing.join(", ")}. It may have been edited or cut short.`,
    };
  }
  const notLists = LIST_FIELDS.filter((field) => !Array.isArray(value[field]));
  if (notLists.length > 0) {
    return {
      ok: false,
      message: `${fileName} says it is report format ${version}, but ${notLists.join(", ")} should be lists. It may have been edited.`,
    };
  }
  // The engine's own tests validate its output against the full schema; this viewer trusts a
  // file that has the right version and the right top-level shape.
  return { ok: true, report: value as unknown as ProbeReport };
}

/** Brings a format 2 report up to format 3, in place: it ran no reflow check (reflow is null). */
function fromFormat2(value: Record<string, unknown>): void {
  if (!("reflow" in value)) {
    value.reflow = null;
  }
}

/** Brings a format 3 report up to format 4, in place: it ran no page structure check (structure is null). */
function fromFormat3(value: Record<string, unknown>): void {
  if (!("structure" in value)) {
    value.structure = null;
  }
}

/** Brings a format 4 report up to format 5, in place: it raised no alt text alerts (images is null). */
function fromFormat4(value: Record<string, unknown>): void {
  if (!("images" in value)) {
    value.images = null;
  }
  value.schemaVersion = SUPPORTED_SCHEMA_VERSION;
}

/**
 * Brings a format 1 report up to format 2, in place: it ran no keyboard or voice checks
 * (interaction is null), and a fix group's rule was called axeRule. Everything else is the same.
 */
function fromFormat1(value: Record<string, unknown>): void {
  if (!("interaction" in value)) {
    value.interaction = null;
  }
  if (Array.isArray(value.fixGroups)) {
    value.fixGroups = value.fixGroups.map((group: unknown) => {
      if (!isObject(group) || !("axeRule" in group)) {
        return group;
      }
      const { axeRule, ...rest } = group;
      return { ...rest, rule: axeRule };
    });
  }
}

function notAReport(fileName: string): string {
  return `${fileName} doesn't look like a WCAG Checker report: it has no report format version.`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
