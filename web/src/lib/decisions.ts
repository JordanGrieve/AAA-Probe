// Decisions people record about findings, saved as probe-decisions.json and committed to the
// scanned site's repository, so git records who decided and when (FRONTEND-PLAN D3). `probe
// summary --decisions` reads the same file (dev.probe.summary.DecisionsFile), so the rules here
// match the engine's:
//   - a decision belongs to one page (the report's target.requestedUrl) and one finding (its key);
//   - it applies only while the finding's fingerprint is the one it was made against;
//   - on a failed finding only false-positive and not-applicable dismiss it, and a dismissed
//     failure is still shown, with its note.
// Pure functions: the store that keeps them in the browser is decision-store.ts.
import type { Decision, ProbeDecisions } from "@/generated/decisions";
import { type AnyFinding, findingKey, fingerprint } from "./finding-key";
import type { Report } from "./report";

export type { Decision } from "@/generated/decisions";
export type DecisionKind = Decision["decision"];
/** Which list a finding is in, which decides the choices offered. */
export type FindingState = "failed" | "needs-human";

/** The file's usual name, which the viewer recognises among the files opened. */
export const DECISIONS_FILE_NAME = "probe-decisions.json";
/** The file shape this viewer reads and writes. Typed from the schema's const. */
export const SUPPORTED_DECISIONS_VERSION: ProbeDecisions["decisionsVersion"] = 1;

const KINDS: readonly DecisionKind[] = ["meets", "does-not-meet", "not-applicable", "false-positive"];
const FIELDS = new Set(["page", "key", "fingerprint", "decision", "note", "by", "date"]);
const KEY_PATTERN = /^[^|]+\|.+$/s;
const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** The decisions offered for each kind of finding, in the order shown. */
export const CHOICES: Record<FindingState, { value: DecisionKind; label: string }[]> = {
  failed: [
    { value: "false-positive", label: "False positive: the measurement is wrong for this element" },
    { value: "not-applicable", label: "Not applicable: the criterion doesn't apply to this element" },
  ],
  "needs-human": [
    { value: "meets", label: "Meets: I checked, and it meets the criterion" },
    { value: "does-not-meet", label: "Doesn't meet: I checked, and it doesn't" },
    { value: "not-applicable", label: "Not applicable: the criterion doesn't apply to this element" },
  ],
};

/** A decision in a few words, as the summary and the viewer say it. */
export function decisionWords(kind: DecisionKind): string {
  switch (kind) {
    case "meets":
      return "meets";
    case "does-not-meet":
      return "doesn't meet";
    case "not-applicable":
      return "not applicable";
    case "false-positive":
      return "false positive";
  }
}

/** Whether a decision of this kind dismisses a failed finding. */
export function dismissesFailure(kind: DecisionKind): boolean {
  return kind === "false-positive" || kind === "not-applicable";
}

/** A decisions file among the files opened: probe-decisions.json, or a browser's renamed copy such as "probe-decisions (1).json". */
export function isDecisionsFileName(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  return name.startsWith("probe-decisions") && name.endsWith(".json");
}

export type DecisionsParse = { ok: true; decisions: Decision[] } | { ok: false; message: string };

/** Reads a decisions file's text. A file with any problem is refused whole, as `probe summary` refuses it. */
export function parseDecisionsText(text: string, fileName: string): DecisionsParse {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `${fileName} isn't valid JSON (${detail}).` };
  }
  return checkDecisions(value, fileName);
}

/** Checks a parsed decisions file against schema/decisions.schema.json, plus a real date and one decision per finding per page. */
export function checkDecisions(value: unknown, fileName: string): DecisionsParse {
  const where = `The decisions file ${fileName}: `;
  if (!isObject(value)) {
    return { ok: false, message: `${where}it should be an object with decisionsVersion and decisions.` };
  }
  for (const field of Object.keys(value)) {
    if (field !== "decisionsVersion" && field !== "decisions") {
      return {
        ok: false,
        message: `${where}unexpected field ${field}. Only decisionsVersion and decisions belong at the top.`,
      };
    }
  }
  if (value.decisionsVersion !== SUPPORTED_DECISIONS_VERSION) {
    return {
      ok: false,
      message: `${where}decisionsVersion should be ${SUPPORTED_DECISIONS_VERSION}, not ${describe(value.decisionsVersion)}. This viewer reads decisions file version ${SUPPORTED_DECISIONS_VERSION}.`,
    };
  }
  if (!Array.isArray(value.decisions)) {
    return { ok: false, message: `${where}decisions should be a list, not ${describe(value.decisions)}.` };
  }
  const decisions: Decision[] = [];
  const seen = new Set<string>();
  for (const [index, item] of (value.decisions as unknown[]).entries()) {
    const checked = checkDecision(item, `${where}decisions[${index}]`);
    if (typeof checked === "string") {
      return { ok: false, message: checked };
    }
    const id = identity(checked.page, checked.key);
    if (seen.has(id)) {
      return {
        ok: false,
        message: `${where}decisions[${index}] is a second decision for ${checked.key} on ${checked.page}. Keep one decision per finding per page.`,
      };
    }
    seen.add(id);
    decisions.push(checked);
  }
  return { ok: true, decisions };
}

/** One decision, or a message saying what is wrong with it. */
export function checkDecision(item: unknown, at: string): Decision | string {
  if (!isObject(item)) {
    return `${at} should be an object, not ${describe(item)}.`;
  }
  for (const field of Object.keys(item)) {
    if (!FIELDS.has(field)) {
      return `${at}.${field} is not a field a decision has. It has page, key, fingerprint, decision, note, by and date.`;
    }
  }
  const text = (field: string): string | { problem: string } => {
    const v = item[field];
    if (v === undefined) return { problem: `${at}.${field} is missing.` };
    if (typeof v !== "string") return { problem: `${at}.${field} should be text, not ${describe(v)}.` };
    return v;
  };
  const page = text("page");
  if (typeof page !== "string") return page.problem;
  if (page === "") return `${at}.page is empty. It should be the page's URL as it was scanned.`;
  const key = text("key");
  if (typeof key !== "string") return key.problem;
  if (!KEY_PATTERN.test(key)) return `${at}.key should look like <rule>|<selector>, not: ${key}`;
  const print = text("fingerprint");
  if (typeof print !== "string") return print.problem;
  const kind = text("decision");
  if (typeof kind !== "string") return kind.problem;
  if (!(KINDS as readonly string[]).includes(kind)) {
    return `${at}.decision should be meets, does-not-meet, not-applicable or false-positive, not: ${kind}`;
  }
  const note = text("note");
  if (typeof note !== "string") return note.problem;
  if (note.trim() === "") return `${at}.note is empty. Say why the decision was made.`;
  let by: string | undefined;
  if ("by" in item) {
    const value = text("by");
    if (typeof value !== "string") return value.problem;
    by = value;
  }
  const date = text("date");
  if (typeof date !== "string") return date.problem;
  if (!isRealDay(date)) return `${at}.date should be a day written YYYY-MM-DD, not: ${date}`;

  const decision: Decision = { page, key, fingerprint: print, decision: kind as DecisionKind, note, date };
  if (by !== undefined) decision.by = by;
  return decision;
}

/** A YYYY-MM-DD date that names a real day: 2024-02-29 is one, 2026-02-30 isn't. */
export function isRealDay(date: string): boolean {
  if (!DATE_PATTERN.test(date)) return false;
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const day = new Date(Date.UTC(y, m - 1, d));
  return day.getUTCFullYear() === y && day.getUTCMonth() === m - 1 && day.getUTCDate() === d;
}

/** Today in the browser's own time zone, YYYY-MM-DD. */
export function today(now: Date = new Date()): string {
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mm}-${dd}`;
}

/**
 * Changes made in this browser, for one page, by finding key: a new or changed decision, or
 * null for a decision removed. Kept apart from the opened file so a removal survives merging.
 */
export type Edits = Record<string, Decision | null>;

/** The opened file's decisions with this browser's changes applied, sorted by page then key. */
export function merge(base: readonly Decision[], editsByPage: Readonly<Record<string, Edits>>): Decision[] {
  const byId = new Map<string, Decision>();
  for (const d of base) byId.set(identity(d.page, d.key), d);
  for (const [page, edits] of Object.entries(editsByPage)) {
    for (const [key, edit] of Object.entries(edits)) {
      if (edit === null) byId.delete(identity(page, key));
      else byId.set(identity(page, key), edit);
    }
  }
  return [...byId.values()].sort(byPageThenKey);
}

/** The file to download: every decision, sorted, two-space indented, ending in a newline. */
export function serialize(decisions: readonly Decision[]): string {
  const file: ProbeDecisions = {
    decisionsVersion: SUPPORTED_DECISIONS_VERSION,
    // Fields in the schema's order, so a diff of the file reads well.
    decisions: [...decisions].sort(byPageThenKey).map((d): Decision => ({
      page: d.page,
      key: d.key,
      fingerprint: d.fingerprint,
      decision: d.decision,
      note: d.note,
      ...(d.by !== undefined && d.by.trim() !== "" ? { by: d.by } : {}),
      date: d.date,
    })),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export interface NewDecision {
  page: string;
  finding: AnyFinding;
  decision: DecisionKind;
  note: string;
  by: string;
  date: string;
}

/** A decision for a finding as it is now, or why it can't be recorded. */
/** What is wrong with a decision's note, or null when it will do: every decision says why. */
export function noteProblem(note: string): string | null {
  return note.trim() === "" ? "Write a note saying why: what you checked and what you saw." : null;
}

export function makeDecision(input: NewDecision): Decision | string {
  const problem = noteProblem(input.note);
  if (problem !== null) {
    return problem;
  }
  const decision: Decision = {
    page: input.page,
    key: findingKey(input.finding),
    fingerprint: fingerprint(input.finding),
    decision: input.decision,
    note: input.note.trim(),
    date: input.date,
  };
  if (input.by.trim() !== "") decision.by = input.by.trim();
  return decision;
}

export interface DecisionStatus {
  decision: Decision;
  /** False when the element changed since: the decision is not applied and needs a fresh look. */
  current: boolean;
  /** False for a decision that does nothing on this kind of finding (meets on a failure). */
  used: boolean;
}

/** The decision recorded for this finding on this page, if any, and whether it still applies. */
export function statusFor(
  decisions: readonly Decision[],
  page: string,
  finding: AnyFinding,
  state: FindingState,
): DecisionStatus | null {
  const key = findingKey(finding);
  const decision = decisions.find((d) => d.page === page && d.key === key);
  if (decision === undefined) return null;
  return {
    decision,
    current: decision.fingerprint === fingerprint(finding),
    used: state === "needs-human" || dismissesFailure(decision.decision),
  };
}

export interface PageDecisionCounts {
  needsHuman: { total: number; decided: number; open: number };
  failed: { total: number; dismissed: number };
  /** Decisions not applied because the element changed. */
  stale: number;
  /** Decisions on a failed finding that don't dismiss it. */
  notUsed: number;
  /** Decisions for this page matching none of its failed or needs-a-human findings. */
  noLongerFound: Decision[];
}

/** What the decisions do on one page: the same rules as `probe summary` (PageDecisions.java). */
export function pageDecisions(report: Report, decisions: readonly Decision[]): PageDecisionCounts {
  const page = report.target.requestedUrl;
  const failed: AnyFinding[] = [
    ...report.failed,
    ...(report.axe?.failed ?? []),
    ...(report.interaction?.failed ?? []),
    ...(report.reflow?.failed ?? []),
  ];
  const human: AnyFinding[] = [
    ...report.needsHuman,
    ...(report.axe?.needsHuman ?? []),
    ...(report.interaction?.needsHuman ?? []),
    ...(report.reflow?.needsHuman ?? []),
    ...(report.structure?.needsHuman ?? []),
    ...(report.images?.needsHuman ?? []),
  ];
  const counts: PageDecisionCounts = {
    needsHuman: { total: human.length, decided: 0, open: human.length },
    failed: { total: failed.length, dismissed: 0 },
    stale: 0,
    notUsed: 0,
    noLongerFound: [],
  };
  const matched = new Set<string>();
  const visit = (finding: AnyFinding, state: FindingState) => {
    const status = statusFor(decisions, page, finding, state);
    if (status === null) return;
    matched.add(status.decision.key);
    if (!status.current) counts.stale++;
    else if (state === "needs-human") counts.needsHuman.decided++;
    else if (status.used) counts.failed.dismissed++;
    else counts.notUsed++;
  };
  failed.forEach((f) => visit(f, "failed"));
  human.forEach((f) => visit(f, "needs-human"));
  counts.needsHuman.open = human.length - counts.needsHuman.decided;
  counts.noLongerFound = decisions.filter((d) => d.page === page && !matched.has(d.key));
  return counts;
}

/** Where this browser keeps its changes for a page until they are downloaded. */
export const STORAGE_PREFIX = "probe-decisions:";

/** This browser's changes for every page, read back from storage; anything unreadable is left out. */
export function loadEdits(storage: Pick<Storage, "length" | "key" | "getItem">): Record<string, Edits> {
  const out: Record<string, Edits> = {};
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i);
    if (name === null || !name.startsWith(STORAGE_PREFIX)) continue;
    const page = name.slice(STORAGE_PREFIX.length);
    let value: unknown;
    try {
      value = JSON.parse(storage.getItem(name) ?? "null");
    } catch {
      continue;
    }
    if (!isObject(value)) continue;
    const edits: Edits = {};
    for (const [key, edit] of Object.entries(value)) {
      if (edit === null) {
        edits[key] = null;
        continue;
      }
      const checked = checkDecision(edit, name);
      if (typeof checked !== "string" && checked.page === page && checked.key === key) edits[key] = checked;
    }
    out[page] = edits;
  }
  return out;
}

export function saveEdits(storage: Pick<Storage, "setItem" | "removeItem">, page: string, edits: Edits): void {
  if (Object.keys(edits).length === 0) storage.removeItem(STORAGE_PREFIX + page);
  else storage.setItem(STORAGE_PREFIX + page, JSON.stringify(edits));
}

function identity(page: string, key: string): string {
  return `${page}\n${key}`;
}

function byPageThenKey(a: Decision, b: Decision): number {
  return a.page < b.page ? -1 : a.page > b.page ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function describe(value: unknown): string {
  if (value === undefined) return "missing";
  const shown = JSON.stringify(value) ?? String(value);
  return shown.length > 40 ? `${shown.slice(0, 40)}…` : shown;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
