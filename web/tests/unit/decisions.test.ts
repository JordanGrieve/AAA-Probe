import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import {
  checkDecisions,
  type Decision,
  type Edits,
  isDecisionsFileName,
  isRealDay,
  loadEdits,
  makeDecision,
  merge,
  pageDecisions,
  parseDecisionsText,
  saveEdits,
  serialize,
  STORAGE_PREFIX,
  statusFor,
  today,
} from "@/lib/decisions";
import { buildSet } from "@/lib/files";
import { type AnyFinding, findingKey, fingerprint } from "@/lib/finding-key";
import type { Report } from "@/lib/report";
import { fixtureBytes, type FixtureName, fixtureJson } from "../fixtures";

function schemaFile<T>(name: string): T {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`../../../schema/${name}`, import.meta.url)), "utf-8")) as T;
}

/** The value at a JSON pointer such as /axe/failed/0, or a failure naming the pointer. */
function at(value: unknown, pointer: string): unknown {
  let current = value;
  for (const part of pointer.split("/").slice(1)) {
    expect(current, `${pointer} at ${part}`).toBeTypeOf("object");
    current = (current as Record<string, unknown>)[part];
  }
  expect(current, pointer).toBeDefined();
  return current;
}

function first<T>(items: readonly T[] | undefined, what: string): T {
  const item = items?.[0];
  if (item === undefined) {
    throw new Error(`The fixture has no ${what}`);
  }
  return item;
}

// The same vectors the engine checks in FindingKeyTest: a decision recorded here must be
// found by `probe summary`.
describe("key vectors shared with the engine", () => {
  const { vectors } = schemaFile<{
    vectors: { about: string; fixture: FixtureName; pointer: string; key: string; fingerprint: string }[];
  }>("decision-key-vectors.json");

  it("has vectors for every kind of finding", () => {
    const pointers = vectors.map((v) => v.pointer);
    for (const prefix of ["/failed/", "/needsHuman/", "/axe/failed/", "/axe/needsHuman/"]) {
      expect(
        pointers.some((p) => p.startsWith(prefix)),
        prefix,
      ).toBe(true);
    }
  });

  it.each(vectors.map((v) => [v.about, v] as const))("%s", (_about, v) => {
    const finding = at(fixtureJson(v.fixture), v.pointer) as AnyFinding;
    expect(findingKey(finding)).toBe(v.key);
    expect(fingerprint(finding)).toBe(v.fingerprint);
  });
});

// The same examples the engine's reader and the schema are checked against in DecisionsFileTest.
describe("reading a decisions file", () => {
  type Example = { about: string; file: unknown; mentions?: string };
  const examples = schemaFile<{ valid: Example[]; invalid: Example[]; invalidBeyondSchema: Example[] }>(
    "decisions-examples.json",
  );

  it.each(examples.valid.map((e) => [e.about, e] as const))("reads %s", (_about, e) => {
    const result = checkDecisions(e.file, "probe-decisions.json");
    expect(result).toEqual({ ok: true, decisions: (e.file as { decisions: Decision[] }).decisions });
  });

  it.each([...examples.invalid, ...examples.invalidBeyondSchema].map((e) => [e.about, e] as const))(
    "refuses %s",
    (_about, e) => {
      const result = checkDecisions(e.file, "probe-decisions.json");
      expect(result.ok).toBe(false);
      expect(result.ok ? "" : result.message).toContain(e.mentions);
    },
  );

  it("refuses text that isn't JSON, naming the file", () => {
    const result = parseDecisionsText("{ not json", "probe-decisions.json");
    expect(result.ok ? "" : result.message).toContain("probe-decisions.json isn't valid JSON");
  });

  it("knows real days", () => {
    expect(isRealDay("2024-02-29")).toBe(true);
    expect(isRealDay("2026-02-29")).toBe(false);
    expect(isRealDay("2026-13-01")).toBe(false);
    expect(today(new Date(2026, 10, 5, 23, 30))).toBe("2026-11-05");
  });

  it("recognises the file by its name, including a browser's renamed download", () => {
    expect(isDecisionsFileName("probe-decisions.json")).toBe(true);
    expect(isDecisionsFileName("repo/probe-decisions (1).json")).toBe(true);
    expect(isDecisionsFileName("page-001.json")).toBe(false);
  });
});

const audit: Report = fixtureJson("audit");
const PAGE = audit.target.requestedUrl;
const grey = first(audit.failed, "contrast failure");
const human = first(audit.needsHuman, "needs-a-human item");

function decide(finding: AnyFinding, decision: Decision["decision"], page = PAGE): Decision {
  const made = makeDecision({ page, finding, decision, note: "Checked by hand.", by: "Sam", date: "2026-11-21" });
  expect(made).toBeTypeOf("object");
  return made as Decision;
}

describe("recording a decision", () => {
  it("takes the finding's key and fingerprint, and needs a note", () => {
    expect(decide(grey, "false-positive")).toEqual({
      page: PAGE,
      key: findingKey(grey),
      fingerprint: fingerprint(grey),
      decision: "false-positive",
      note: "Checked by hand.",
      by: "Sam",
      date: "2026-11-21",
    });
    expect(
      makeDecision({ page: PAGE, finding: grey, decision: "false-positive", note: "  ", by: "", date: "2026-11-21" }),
    ).toBe("Write a note saying why: what you checked and what you saw.");
    const nameless = makeDecision({
      page: PAGE,
      finding: grey,
      decision: "not-applicable",
      note: "Logo.",
      by: " ",
      date: "2026-11-21",
    });
    expect(nameless).not.toHaveProperty("by");
  });
});

describe("what a decision does", () => {
  it("dismisses a failure while the element is unchanged", () => {
    const counts = pageDecisions(audit, [decide(grey, "false-positive")]);
    expect(counts.failed).toEqual({ total: audit.failed.length, dismissed: 1 });
    expect(statusFor([decide(grey, "false-positive")], PAGE, grey, "failed")).toMatchObject({
      current: true,
      used: true,
    });
  });

  it("flags a decision for a fresh look when the element changed, and doesn't apply it", () => {
    const stale = { ...decide(grey, "false-positive"), fingerprint: "Grey 777|#888888|#ffffff" };
    expect(statusFor([stale], PAGE, grey, "failed")).toMatchObject({ current: false });
    const counts = pageDecisions(audit, [stale]);
    expect(counts.failed.dismissed).toBe(0);
    expect(counts.stale).toBe(1);
  });

  it("never applies a decision made on another page", () => {
    const elsewhere = decide(grey, "false-positive", "https://example.com/other");
    expect(statusFor([elsewhere], PAGE, grey, "failed")).toBeNull();
    expect(pageDecisions(audit, [elsewhere]).failed.dismissed).toBe(0);
  });

  it("counts needs-a-human items as decided or open", () => {
    const counts = pageDecisions(audit, [decide(human, "meets")]);
    // The contrast reviews and the page structure check's items: the demo page has no headings or landmarks.
    const total = audit.needsHuman.length + (audit.structure?.needsHuman.length ?? 0);
    expect(counts.needsHuman).toEqual({ total, decided: 1, open: total - 1 });
  });

  it("uses only false positive and not applicable on a failure", () => {
    const counts = pageDecisions(audit, [decide(grey, "meets")]);
    expect(counts.failed.dismissed).toBe(0);
    expect(counts.notUsed).toBe(1);
  });

  it("lists decisions that match nothing as no longer found", () => {
    const gone = { ...decide(grey, "false-positive"), key: "text-contrast|p.gone" };
    expect(pageDecisions(audit, [gone]).noLongerFound).toEqual([gone]);
  });
});

describe("merging and downloading", () => {
  const fromFile = [decide(grey, "false-positive"), decide(human, "meets")];

  it("keeps every decision through a download and a reopen", () => {
    const other = decide(grey, "not-applicable", "https://example.com/b");
    const merged = merge(fromFile, { "https://example.com/b": { [other.key]: other } });
    const reread = parseDecisionsText(serialize(merged), "probe-decisions.json");
    expect(reread).toEqual({ ok: true, decisions: merged });
    expect(merged).toHaveLength(3);
  });

  it("lets this browser's changes replace and remove decisions from the file", () => {
    const changed = { ...decide(grey, "not-applicable"), note: "Part of the logo." };
    const edits: Edits = { [changed.key]: changed, [findingKey(human)]: null };
    expect(merge(fromFile, { [PAGE]: edits })).toEqual([changed]);
  });

  it("writes a stable file: sorted, fields in the schema's order, a newline at the end", () => {
    const text = serialize([...fromFile].reverse());
    expect(text.endsWith("}\n")).toBe(true);
    const keys = (JSON.parse(text) as { decisions: Decision[] }).decisions.map((d) => d.key);
    expect(keys).toEqual([...keys].sort());
    expect(Object.keys((JSON.parse(text) as { decisions: Decision[] }).decisions[0] ?? {})).toEqual([
      "page",
      "key",
      "fingerprint",
      "decision",
      "note",
      "by",
      "date",
    ]);
  });
});

describe("keeping changes in the browser", () => {
  function memoryStorage() {
    const items = new Map<string, string>();
    return {
      get length() {
        return items.size;
      },
      key: (i: number) => [...items.keys()][i] ?? null,
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
      removeItem: (k: string) => void items.delete(k),
    };
  }

  it("saves and reloads changes per page, including removals", () => {
    const storage = memoryStorage();
    const d = decide(grey, "false-positive");
    saveEdits(storage, PAGE, { [d.key]: d, "text-contrast|p.removed": null });
    storage.setItem(`${STORAGE_PREFIX}https://example.com/broken`, "{ not json");
    storage.setItem("unrelated", "x");

    expect(loadEdits(storage)).toEqual({ [PAGE]: { [d.key]: d, "text-contrast|p.removed": null } });

    saveEdits(storage, PAGE, {});
    expect(storage.getItem(STORAGE_PREFIX + PAGE)).toBeNull();
  });
});

describe("opening a decisions file with the reports", () => {
  it("reads it by its name and doesn't take it for a report", async () => {
    const file = serialize([decide(grey, "false-positive")]);
    const set = await buildSet([
      { path: "audit.json", data: fixtureBytes("audit.json") },
      { path: "audit.jpg", data: fixtureBytes("audit.jpg") },
      { path: "probe-decisions.json", data: strToU8(file) },
    ]);
    expect(set.pages).toHaveLength(1);
    expect(set.decisions).toEqual({ name: "probe-decisions.json", decisions: [decide(grey, "false-positive")] });
    expect(set.notes).toEqual([]);
  });

  it("says why an invalid one isn't used", async () => {
    const set = await buildSet([
      { path: "audit.json", data: fixtureBytes("audit.json") },
      { path: "probe-decisions.json", data: strToU8('{"decisionsVersion": 1, "decisions": [{}]}') },
    ]);
    expect(set.decisions).toBeNull();
    expect(set.decisionsProblem).toContain("decisions[0].page is missing");
    expect(set.notes.join(" ")).toContain("decisions[0].page is missing");
  });

  it("can be opened on its own", async () => {
    const set = await buildSet([{ path: "probe-decisions.json", data: strToU8(serialize([])) }]);
    expect(set.pages).toEqual([]);
    expect(set.decisions).toEqual({ name: "probe-decisions.json", decisions: [] });
    expect(set.notes).toEqual([]);
  });
});
