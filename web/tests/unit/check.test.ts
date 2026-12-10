// A check's overview (lib/check.ts): each page from its audit, the totals, and the fixes merged
// across pages, from the engine's real fixture reports.
import { describe, expect, it } from "vitest";
import { REPORTS_DEADLINE_MS, checkPage, checkTotals, fetchCheckPages, mergeFixes, type CheckPage } from "@/lib/check";
import { countsFor } from "@/lib/derive";
import { parseAudit, type Audit, type AuditResult, type Check, type CheckAudit, type Fetch } from "@/lib/scan-api";
import { CHECK_PAGE_UNREADABLE } from "@/lib/words";
import { fixtureJson, type FixtureName } from "../fixtures";

function entry(id: string, status: CheckAudit["status"], failure: CheckAudit["failure"] = null): CheckAudit {
  return { id, url: `https://example.com/${id}/`, status, stage: null, failure };
}

function answer(id: string, report: unknown, status: Audit["status"] = "done"): AuditResult {
  const audit = parseAudit({
    id,
    url: `https://example.com/${id}/`,
    status,
    stage: null,
    createdAt: "2026-12-09T10:00:00Z",
    finishedAt: null,
    failure: status === "failed" ? { code: "timeout", message: "" } : null,
    report,
    screenshot: null,
  });
  expect(audit, "the test's audit body").not.toBeNull();
  return { kind: "audit", audit: audit as Audit };
}

/** A page whose report is this fixture. */
function page(id: string, fixture: FixtureName): CheckPage {
  return checkPage(entry(id, "done"), answer(id, fixtureJson(fixture)));
}

describe("checkPage", () => {
  it("is the page's counts and fix groups when its report can be read", () => {
    const result = page("one", "axe");
    const counts = countsFor(fixtureJson("axe"));
    expect(result).toMatchObject({
      kind: "report",
      id: "one",
      url: "https://example.com/one/",
      counts: { failed: counts.failed.total, needsHuman: counts.needsHuman.total, notTested: counts.notTested.total },
    });
    expect(result.kind === "report" && result.groups.map((g) => g.id)).toEqual(
      fixtureJson("axe").fixGroups.map((g) => g.id),
    );
  });

  it("is failed, with the code, for a page the check says failed (no report is fetched)", () => {
    expect(checkPage(entry("x", "failed", { code: "site-blocked", message: "Bot check." }), null)).toEqual({
      kind: "failed",
      id: "x",
      url: "https://example.com/x/",
      code: "site-blocked",
    });
    expect(checkPage(entry("x", "failed", { code: "new-code", message: "" }), null)).toMatchObject({
      code: "internal",
    });
  });

  it("is failed when the audit itself says so", () => {
    expect(checkPage(entry("x", "done"), answer("x", null, "failed"))).toMatchObject({
      kind: "failed",
      code: "timeout",
    });
  });

  it("says why a page can't be shown: not fetched, not finished, or a report that can't be read", () => {
    expect(checkPage(entry("x", "done"), null)).toMatchObject({
      kind: "unreadable",
      problem: CHECK_PAGE_UNREADABLE.fetch,
    });
    expect(checkPage(entry("x", "done"), { kind: "unreachable" })).toMatchObject({
      problem: CHECK_PAGE_UNREADABLE.fetch,
    });
    expect(checkPage(entry("x", "queued"), null)).toMatchObject({ problem: CHECK_PAGE_UNREADABLE.unfinished });
    expect(checkPage(entry("x", "done"), answer("x", null, "running"))).toMatchObject({
      problem: CHECK_PAGE_UNREADABLE.unfinished,
    });
    const notAReport = checkPage(entry("x", "done"), answer("x", { hello: "world" }));
    expect(notAReport.kind).toBe("unreadable");
    expect(notAReport.kind === "unreadable" && notAReport.problem).not.toBe("");
  });

  it("is unreadable, not a thrown error, when a report passes the checks but its counts can't be worked out", () => {
    // An axe section with no lists: checkReport and groupViews let it through (no fix groups),
    // but counting its findings fails. Thrown, it rejected the whole overview's fetch.
    const odd = { ...fixtureJson("axe"), axe: {}, fixGroups: [] };
    const result = checkPage(entry("x", "done"), answer("x", odd));
    expect(result.kind).toBe("unreadable");
    expect(result.kind === "unreadable" && result.problem).not.toBe("");
  });

  it("says so when a fix group points at a finding the report doesn't have", () => {
    const report = fixtureJson("axe");
    const broken = { ...report, fixGroups: report.fixGroups.map((g) => ({ ...g, findings: [99] })) };
    const result = checkPage(entry("x", "done"), answer("x", broken));
    expect(result.kind).toBe("unreadable");
    expect(result.kind === "unreadable" && result.problem).toMatch(/finding 99/);
  });
});

describe("fetchCheckPages", () => {
  const API = "https://api.example.com";
  const finished: Check = {
    id: "c",
    url: "https://example.com/a/",
    pages: 5,
    status: "done",
    createdAt: "2026-12-09T10:00:00Z",
    foundIn: "sitemap",
    stoppedBy: null,
    audits: [entry("a", "done"), entry("b", "failed", { code: "timeout", message: "" })],
  };

  /** A fetch that never answers: it only gives up when its request is aborted, as a browser's does. */
  const stalled: Fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      const aborted = () => reject(new DOMException("Aborted", "AbortError"));
      if (init?.signal?.aborted) aborted();
      init?.signal?.addEventListener("abort", aborted);
    });

  it("fetches only the finished pages' reports, and reads each page", async () => {
    const asked: string[] = [];
    const answering: Fetch = async (url) => {
      asked.push(url);
      const body = (answer("a", fixtureJson("axe")) as { audit: Audit }).audit;
      return new Response(JSON.stringify(body), { status: 200 });
    };
    const pages = await fetchCheckPages(API, finished, new AbortController().signal, answering);
    expect(asked).toEqual([`${API}/v1/audits/a`]);
    expect(pages.map((p) => p.kind)).toEqual(["report", "failed"]);
  });

  it("gives up on a report that never comes after the deadline: that page can't be shown, the rest still can", async () => {
    const started = Date.now();
    const pages = await fetchCheckPages(API, finished, new AbortController().signal, stalled, 50);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(pages[0]).toMatchObject({ kind: "unreadable", problem: CHECK_PAGE_UNREADABLE.fetch });
    expect(pages[1]).toMatchObject({ kind: "failed", code: "timeout" });
    expect(REPORTS_DEADLINE_MS).toBeGreaterThanOrEqual(30_000);
  });

  it("stops fetching as soon as the page is left, before the deadline", async () => {
    const leaving = new AbortController();
    const started = Date.now();
    const done = fetchCheckPages(API, finished, leaving.signal, stalled, 60_000);
    leaving.abort();
    expect((await done)[0]).toMatchObject({ kind: "unreadable" });
    expect(Date.now() - started).toBeLessThan(5000);
    const already = await fetchCheckPages(API, finished, leaving.signal, stalled, 60_000);
    expect(already[0]).toMatchObject({ kind: "unreadable" });
  });
});

describe("checkTotals", () => {
  it("sums the counts of the pages whose reports were read, and counts those pages", () => {
    const pages = [
      page("a", "audit"),
      page("b", "axe"),
      checkPage(entry("c", "failed", { code: "timeout", message: "" }), null),
      checkPage(entry("d", "done"), null),
    ];
    const audit = countsFor(fixtureJson("audit"));
    const axe = countsFor(fixtureJson("axe"));
    expect(checkTotals(pages)).toEqual({
      failed: audit.failed.total + axe.failed.total,
      needsHuman: audit.needsHuman.total + axe.needsHuman.total,
      notTested: audit.notTested.total + axe.notTested.total,
      pages: 2,
    });
  });

  it("is all zero when no page could be read", () => {
    expect(checkTotals([checkPage(entry("c", "failed"), null)])).toEqual({
      failed: 0,
      needsHuman: 0,
      notTested: 0,
      pages: 0,
    });
  });
});

describe("mergeFixes", () => {
  it("is one fix per rule across the pages, saying on which pages and how many failures each", () => {
    // The reflow rule fails on all three pages: 2, 1 and 1.
    const fixes = mergeFixes([page("a", "reflow"), page("b", "alt"), page("c", "interaction")]);
    const reflow = fixes.find((f) => f.key === "reflow-rule-reflow");
    expect(reflow).toMatchObject({ failures: 4, clears: true, level: "AA" });
    expect(reflow?.pages).toEqual([
      { id: "a", url: "https://example.com/a/", failures: 2 },
      { id: "b", url: "https://example.com/b/", failures: 1 },
      { id: "c", url: "https://example.com/c/", failures: 1 },
    ]);
    expect(fixes.filter((f) => f.key === "reflow-rule-reflow")).toHaveLength(1);
  });

  it("keeps the same text colour apart when the pages would change it to different colours", () => {
    // #777777 at AA: #707070 on one page, #767676 or #595959 on another, and no shared colour on a third.
    const fixes = mergeFixes([page("a", "audit"), page("b", "reveal"), page("c", "fix-groups")]);
    const grey = fixes.filter((f) => f.key.startsWith("contrast-777777-aa|"));
    expect(grey.map((f) => f.key).sort()).toEqual([
      "contrast-777777-aa|",
      "contrast-777777-aa|#707070",
      "contrast-777777-aa|#767676,#595959",
    ]);
    // A group with no shared colour only holds its failures together.
    expect(grey.find((f) => f.key === "contrast-777777-aa|")?.clears).toBe(false);
  });

  it("merges the same colour change on two pages into one", () => {
    const fixes = mergeFixes([page("a", "reveal"), page("b", "reveal")]);
    expect(fixes).toHaveLength(1);
    expect(fixes[0]).toMatchObject({ failures: 2, pages: [{ id: "a" }, { id: "b" }] });
    expect(fixes[0]?.headline).toMatch(/^Darken .* text #777777 to #767676 \(AA\) or #595959 \(AAA\)$/);
  });

  it("ranks level A first, then the most failures cleared, then the most pages, then the order first met", () => {
    const fixes = mergeFixes([page("a", "axe"), page("b", "fix-groups"), page("c", "reflow"), page("d", "alt")]);
    expect(fixes.map((f) => `${f.level}:${f.failures}:${f.pages.length}`)).toEqual([
      "A:2:1", // image-alt
      "A:1:1", // button-name
      "A:1:1", // label, after button-name as the axe page lists it
      "AA:3:2", // the reflow rule on two pages
      "AA:2:1", // #777777, no shared colour
      "AA:1:1", // #aaaaaa
      "AAA:8:1",
      "AAA:3:1",
      "AAA:2:1",
    ]);
    expect(fixes.slice(1, 3).map((f) => f.key)).toEqual(["axe-rule-button-name", "axe-rule-label"]);
  });

  it("puts a fix with no level last, and leaves out pages without a report", () => {
    const report = fixtureJson("axe");
    const noLevel = {
      ...report,
      fixGroups: report.fixGroups.map((g) => (g.id === "axe-rule-image-alt" ? { ...g, level: null } : g)),
    };
    const fixes = mergeFixes([
      checkPage(entry("a", "done"), answer("a", noLevel)),
      checkPage(entry("b", "failed"), null),
    ]);
    expect(fixes.at(-1)?.key).toBe("axe-rule-image-alt");
    expect(fixes.flatMap((f) => f.pages.map((p) => p.id))).not.toContain("b");
  });

  it("is empty when nothing failed on any page", () => {
    expect(mergeFixes([page("a", "structure")])).toEqual([]);
  });
});
