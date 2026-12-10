// The wording of a check of several pages (lib/words.ts): the scan box's opt-in and hint, each
// page's state, the progress the live region says, and where the pages came from.
import { describe, expect, it } from "vitest";
import { parseCheck, type Check, type CheckAudit } from "@/lib/scan-api";
import {
  CHECK_GAVE_UP,
  CHECK_HEADINGS,
  CHECK_LIVE,
  CHECK_PAGES_LABEL,
  CHECK_PAGE_UNREADABLE,
  CHECK_ROW_STATES,
  CHECK_SENTENCES,
  INVALID_PAGES,
  SCAN_NOTICE,
  checkCountedText,
  checkEndedText,
  checkFixMeta,
  checkFixPagesText,
  checkFixesLead,
  checkHeadline,
  checkPageState,
  checkProgressText,
  checkRunningNote,
  checkUnexpectedText,
  foundInText,
  pagesSourceText,
  scanHintText,
  stoppedByText,
} from "@/lib/words";
import { bannedWordsIn } from "../wording";

describe("the check page's headings, live region and sentences", () => {
  it("has a heading for running and for each way it can end, each different, and says each end as a sentence", () => {
    expect(CHECK_HEADINGS.running).toBe("Checking pages");
    expect(new Set(Object.values(CHECK_HEADINGS)).size).toBe(Object.keys(CHECK_HEADINGS).length);
    for (const end of ["not-found", "unreachable", "gave-up", "unexpected"] as const) {
      expect(checkEndedText(end)).toBe(`${CHECK_HEADINGS[end]}.`);
    }
  });

  it("says in the live region what is happening before, while the reports come, and when done", () => {
    expect(CHECK_LIVE.waiting).toBe("Asking the scanner how the check is going.");
    expect(CHECK_LIVE.fetching).toBe("Every page is finished. Fetching their reports.");
    expect(CHECK_LIVE.done).toBe("The check is done. The overview is below.");
  });

  it("says how many more pages a running check looks for, and the scanner's unreadable answer with its status", () => {
    expect(checkRunningNote(4)).toContain("finds up to 4 more pages of the site");
    expect(checkRunningNote(1)).toContain("finds up to 1 more page of the site");
    expect(checkUnexpectedText(502)).toBe("The scanner answered with something WCAG Checker couldn’t read (HTTP 502).");
    expect(CHECK_GAVE_UP).toMatch(/^The check hasn’t finished after twenty minutes/);
  });

  it("splits each linked sentence into the words, the link's words, and the end", () => {
    for (const sentence of Object.values(CHECK_SENTENCES)) {
      expect(sentence.before).toMatch(/[a-z.=]$/);
      expect(sentence.link).not.toBe("");
      expect(sentence.after).toBe(".");
    }
    expect(CHECK_SENTENCES.keepOpen.link).toBe("the link to this check");
    expect(CHECK_SENTENCES.notFound.link).toBe("Start a new scan");
  });

  it("carries the reports' notice word for word, as the footer says it", () => {
    expect(SCAN_NOTICE).toBe("An automated scan can't show a page is accessible. It shows what was measured.");
    expect(bannedWordsIn(SCAN_NOTICE, true)).toEqual([]);
  });
});

describe("checkFixesLead and checkFixMeta", () => {
  it("never says nothing failed when no page's report could be read", () => {
    expect(checkFixesLead(0, 0)).toBe("No page’s report could be read, so there is nothing to rank.");
    expect(checkFixesLead(0, 0)).not.toMatch(/Nothing failed/);
    expect(checkFixesLead(0, 2)).toMatch(/^Nothing failed on the pages that could be scanned/);
    expect(checkFixesLead(3, 2)).toMatch(/^3 fixes, level A first, then the most failures each clears\./);
    expect(checkFixesLead(1, 1)).toMatch(/^1 fix, /);
  });

  it("says on how many pages, clears or holds, how many failures, and the criteria", () => {
    expect(checkFixMeta({ onPages: 2, pagesRead: 4, clears: true, failures: 3, criteria: ["1.4.10"] })).toBe(
      "On 2 of 4 pages · clears 3 failures · WCAG 1.4.10",
    );
    expect(checkFixMeta({ onPages: 1, pagesRead: 1, clears: false, failures: 1, criteria: ["1.4.3", "1.4.6"] })).toBe(
      "On the one page · holds 1 failure · WCAG 1.4.3 (AA) and 1.4.6 (AAA)",
    );
  });

  it("says why a row has no counts", () => {
    expect(CHECK_ROW_STATES).toEqual({ failed: "Couldn’t be scanned.", unreadable: "Can’t be shown." });
  });
});

function page(status: CheckAudit["status"], stage: CheckAudit["stage"] = null): CheckAudit {
  return { id: "p", url: "https://example.com/", status, stage, failure: null };
}

function check(status: Check["status"], pages: CheckAudit[]): Check {
  const parsed = parseCheck({
    id: "c",
    url: "https://example.com/",
    pages: 5,
    status,
    createdAt: "2026-12-09T10:00:00Z",
    foundIn: null,
    stoppedBy: null,
    audits: pages,
  });
  expect(parsed).not.toBeNull();
  return parsed as Check;
}

describe("the scan box's opt-in", () => {
  it("offers up to four more pages, and promises about 30 seconds only for one page", () => {
    expect(CHECK_PAGES_LABEL).toBe("Also check up to 4 more pages from this site");
    expect(scanHintText(false)).toMatch(/About 30 seconds\./);
    expect(scanHintText(true)).not.toMatch(/30 seconds/);
    expect(scanHintText(true)).toMatch(/a few minutes/);
  });
});

describe("the scan box's answer when the number of pages is refused", () => {
  it("says what to do, naming the opt-in as the box labels it, with no verdict words", () => {
    expect(INVALID_PAGES).toContain("Also check up to 4 more pages");
    expect(CHECK_PAGES_LABEL.startsWith("Also check up to 4 more pages")).toBe(true);
    expect(bannedWordsIn(INVALID_PAGES, true)).toEqual([]);
  });
});

describe("checkPageState", () => {
  it("says where each page has got to in a word or two", () => {
    expect(checkPageState(page("queued"))).toBe("Queued");
    expect(checkPageState(page("running"))).toBe("Loading");
    expect(checkPageState(page("running", "starting-browser"))).toBe("Loading");
    expect(checkPageState(page("running", "loading-page"))).toBe("Loading");
    expect(checkPageState(page("running", "measuring"))).toBe("Measuring");
    expect(checkPageState(page("done"))).toBe("Done");
    expect(checkPageState(page("failed"))).toBe("Couldn’t be scanned");
  });
});

describe("checkProgressText", () => {
  it("follows the first page alone, then counts the pages finished", () => {
    expect(checkProgressText(check("running", []))).toBe("Asking the scanner how the check is going.");
    expect(checkProgressText(check("running", [page("running", "measuring")]))).toBe("The first page: Measuring.");
    expect(checkProgressText(check("done", [page("failed")]))).toBe("1 of 1 page finished.");
    expect(checkProgressText(check("running", [page("done"), page("failed"), page("queued")]))).toBe(
      "2 of 3 pages finished.",
    );
  });
});

describe("foundInText and stoppedByText", () => {
  it("says where the other pages came from, or why there were none, each differently", () => {
    const sentences = (["sitemap", "menu", "none", "unread", null, "other"] as const).map((source) =>
      foundInText(source),
    );
    expect(sentences[0]).toMatch(/sitemap/);
    // A source from a newer service: neutral, since it may or may not have found pages.
    expect(sentences[5]).toBe("The other pages were found on the site itself.");
    expect(sentences[1]).toMatch(/links in the site’s menu/);
    expect(sentences[2]).toMatch(
      /^WCAG Checker found no other pages it could check .* so only this page was checked\.$/,
    );
    expect(sentences[3]).toBe(
      "WCAG Checker couldn’t look for more pages on this site this time, so only this page was checked.",
    );
    expect(sentences[4]).toMatch(/first page couldn’t be scanned/);
    // No source, but the first page was scanned (an older worker during a release finishes it
    // without looking): not "couldn't be scanned", which would be false.
    expect(foundInText(null, true)).toBe(
      "WCAG Checker didn’t look for more pages on this site this time, so only this page was checked.",
    );
    expect(foundInText(null, false)).toBe(sentences[4]);
    // A source given says where the pages came from, whatever the first page did.
    expect(foundInText("sitemap", true)).toBe(sentences[0]);
    expect(new Set(sentences).size).toBe(sentences.length);
  });

  it("never says what a site has or hasn't: the scanner may only have failed to read it", () => {
    for (const source of ["sitemap", "menu", "none"] as const) {
      expect(foundInText(source)).not.toMatch(/has no sitemap|No other pages were found|each part/);
    }
  });

  it("says nothing of where the other pages came from when a limit kept them all out", () => {
    const found = (foundIn: Check["foundIn"], pages: number) => ({
      ...check(
        "done",
        Array.from({ length: pages }, () => page("done")),
      ),
      foundIn,
      stoppedBy: "site" as const,
    });
    for (const source of ["sitemap", "menu", "other"] as const) {
      expect(pagesSourceText(found(source, 1))).toBeNull();
      expect(pagesSourceText(found(source, 2))).toBe(foundInText(source));
    }
    for (const source of ["none", "unread"] as const) {
      expect(pagesSourceText(found(source, 1))).toBe(foundInText(source));
    }
    expect(pagesSourceText(found(null, 1))).toBe(foundInText(null, true));
  });

  it("says nothing when no limit kept pages out, and which limit did when one did", () => {
    expect(stoppedByText(null)).toBeNull();
    const sentences = (["site", "daily", "other"] as const).map(stoppedByText);
    expect(sentences[0]).toMatch(/this site has been scanned as many times/);
    expect(sentences[1]).toMatch(/as many scans as it can/);
    expect(new Set(sentences).size).toBe(3);
    for (const sentence of sentences) expect(sentence).toMatch(/^Fewer pages were checked than asked for, because /);
  });

  it("says which pages the totals count, and how many pages a fix is on", () => {
    // True whether the pages failed or their reports couldn't be fetched: no "couldn't be scanned".
    expect(checkCountedText(0, 3)).toBe("No page’s report could be read, so there are no totals.");
    expect(checkCountedText(0, 1)).toBe("No page’s report could be read, so there are no totals.");
    expect(checkCountedText(1, 1)).toBe("Counted on the one page checked.");
    expect(checkCountedText(5, 5)).toBe("Counted across all 5 pages checked.");
    expect(checkCountedText(4, 5)).toBe("Counted across the 4 pages whose reports could be read, of 5 checked.");
    expect(checkCountedText(1, 2)).toBe("Counted across the 1 page whose report could be read, of 2 checked.");
    expect(checkFixPagesText(1, 1)).toBe("On the one page");
    expect(checkFixPagesText(2, 4)).toBe("On 2 of 4 pages");
  });

  it("uses no verdict words anywhere", () => {
    const all = [
      CHECK_PAGES_LABEL,
      scanHintText(true),
      ...Object.values(CHECK_PAGE_UNREADABLE),
      ...(["sitemap", "menu", "none", "unread", null, "other"] as const).map((source) => foundInText(source)),
      ...(["site", "daily", "other"] as const).map((s) => stoppedByText(s) ?? ""),
    ];
    for (const text of all) expect(bannedWordsIn(text, true)).toEqual([]);
  });
});

describe("checkHeadline", () => {
  const fix = (failures: number, clears = true) => ({ failures, clears });

  it("leads with how few fixes would clear everything, when they would", () => {
    expect(checkHeadline("example.com", { failed: 23, pages: 4 }, [fix(12), fix(8), fix(3)])).toBe(
      "3 fixes would clear all 23 failures on example.com",
    );
    expect(checkHeadline("example.com", { failed: 5, pages: 2 }, [fix(5)])).toBe(
      "1 fix would clear all 5 failures on example.com",
    );
  });

  it("only counts the failures when some have no one fix, or each needs its own", () => {
    expect(checkHeadline("example.com", { failed: 23, pages: 4 }, [fix(20), fix(3, false)])).toBe(
      "23 failures across 4 pages on example.com",
    );
    expect(checkHeadline("example.com", { failed: 1, pages: 1 }, [fix(1)])).toBe(
      "1 failure across 1 page on example.com",
    );
  });

  it("says nothing that was measured failed, or that nothing could be read, and never a verdict", () => {
    const none = checkHeadline("example.com", { failed: 0, pages: 3 }, []);
    const unread = checkHeadline("example.com", { failed: 0, pages: 0 }, []);
    expect(none).toBe("Nothing that was measured failed on example.com");
    expect(unread).toBe("No page could be read on example.com");
    expect(bannedWordsIn(`${none} ${unread}`, true)).toEqual([]);
  });
});
