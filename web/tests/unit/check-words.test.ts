// The wording of a check of several pages (lib/words.ts): the scan box's opt-in and hint, each
// page's state, the progress the live region says, and where the pages came from.
import { describe, expect, it } from "vitest";
import { parseCheck, type Check, type CheckAudit } from "@/lib/scan-api";
import {
  CHECK_PAGES_LABEL,
  CHECK_PAGE_UNREADABLE,
  INVALID_PAGES,
  checkCountedText,
  checkFixPagesText,
  checkPageState,
  checkProgressText,
  foundInText,
  scanHintText,
  stoppedByText,
} from "@/lib/words";
import { bannedWordsIn } from "../wording";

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
    const sentences = (["sitemap", "menu", "none", "unread", null, "other"] as const).map(foundInText);
    expect(sentences[0]).toMatch(/sitemap/);
    // A source from a newer service: neutral, since it may or may not have found pages.
    expect(sentences[5]).toBe("The other pages were found on the site itself.");
    expect(sentences[1]).toMatch(/links in its menu/);
    expect(sentences[2]).toMatch(/^No other pages were found .* so only this page was checked\.$/);
    expect(sentences[3]).toBe(
      "WCAG Checker couldn’t look for more pages on this site this time, so only this page was checked.",
    );
    expect(sentences[4]).toMatch(/first page couldn’t be scanned/);
    expect(new Set(sentences).size).toBe(sentences.length);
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
    expect(checkCountedText(0, 3)).toBe("None of the pages could be scanned, so there is nothing to count.");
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
      ...(["sitemap", "menu", "none", "unread", null, "other"] as const).map(foundInText),
      ...(["site", "daily", "other"] as const).map((s) => stoppedByText(s) ?? ""),
    ];
    for (const text of all) expect(bannedWordsIn(text, true)).toEqual([]);
  });
});
