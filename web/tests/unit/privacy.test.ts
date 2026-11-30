// The privacy page's facts (src/lib/privacy.ts) agree with what the scanner actually does, so the
// page can't drift from the code: how long reports and the rate limits' counts are kept.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LIMIT_COUNTS_KEPT_DAYS, PRIVACY_CONTACT, REPORT_KEPT_DAYS } from "../../src/lib/privacy";
import { INDEXED_PATHS, PRIVACY_PATH } from "../../src/lib/site";

const service = (path: string) => readFileSync(resolve(__dirname, "../../../service/src/main", path), "utf8");

describe("the privacy page's facts", () => {
  it("keeps a report as long as the scanner does (probe.retention)", () => {
    const retention = /^probe\.retention=(\d+)d$/m.exec(service("resources/application.properties"));
    expect(retention).not.toBeNull();
    expect(REPORT_KEPT_DAYS).toBe(Number(retention![1]));
  });

  it("keeps the limits' counts as long as the scanner does: twice its longest window", () => {
    const rateLimits = service("java/dev/probe/jobs/RateLimits.java");
    const longest = /LONGEST_WINDOW = Duration\.ofDays\((\d+)\)/.exec(rateLimits);
    expect(longest).not.toBeNull();
    expect(rateLimits).toContain("2 * Math.max(seconds, LONGEST_WINDOW.toSeconds())");
    expect(LIMIT_COUNTS_KEPT_DAYS).toBe(2 * Number(longest![1]));
  });

  it("gives an email address to write to", () => {
    expect(PRIVACY_CONTACT).toMatch(/^[^@\s]+@[^@\s]+\.[a-z]+$/);
  });

  it("is a page to be found from a search", () => {
    expect(INDEXED_PATHS).toContain(PRIVACY_PATH);
  });
});
