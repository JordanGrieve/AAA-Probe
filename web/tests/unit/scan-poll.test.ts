// The progress page's poller (lib/scan-poll.ts), on Vitest's fake timers: when it asks, when it
// stops, and that nothing happens after it is stopped.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAudit, parseCheck, type Audit, type AuditResult, type Check, type CheckResult } from "@/lib/scan-api";
import {
  CHECK_GIVE_UP_MS,
  FIRST_DELAY_MS,
  GIVE_UP_MS,
  MAX_DELAY_MS,
  MAX_NETWORK_FAILURES,
  NETWORK_RETRY_MS,
  REQUEST_DEADLINE_MS,
  checkKey,
  isCheckFinal,
  isFinal,
  nextDelay,
  pollAudit,
  pollCheck,
  type CheckPollUpdate,
  type PollUpdate,
} from "@/lib/scan-poll";

function audit(status: string, stage: string | null = null): AuditResult {
  const parsed = parseAudit({
    id: "00000000-0000-4000-8000-000000000001",
    url: "https://example.com/",
    status,
    stage,
    createdAt: "2026-11-22T10:00:00Z",
    finishedAt: null,
    failure: status === "failed" ? { code: "timeout", message: "Stopped." } : null,
    report: null,
    screenshot: null,
  });
  expect(parsed, "the test's audit body").not.toBeNull();
  return { kind: "audit", audit: parsed as Audit };
}

/**
 * Starts the poller with answers given in order (the last one repeats). Returns the times, in
 * fake milliseconds since the start, at which it asked, and every update it gave.
 */
function start(answers: AuditResult[]) {
  const asked: number[] = [];
  const updates: PollUpdate[] = [];
  const t0 = Date.now();
  let index = 0;
  const signals: AbortSignal[] = [];
  const stop = pollAudit({
    load: async (signal) => {
      signals.push(signal);
      asked.push(Date.now() - t0);
      const answer = answers[Math.min(index, answers.length - 1)] as AuditResult;
      index += 1;
      return answer;
    },
    onUpdate: (update) => updates.push(update),
  });
  return { asked, updates, stop, signals };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pollAudit", () => {
  it("asks at once, then every second while the audit moves on", async () => {
    const { asked } = start([
      audit("queued"),
      audit("running", "starting-browser"),
      audit("running", "loading-page"),
      audit("running", "measuring"),
    ]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(asked).toEqual([0, 1000, 2000, 3000]);
  });

  it("waits 1.5 times longer after each answer with no change, up to five seconds, and starts again on a change", async () => {
    const queued = audit("queued");
    const { asked } = start([queued, queued, queued, queued, queued, queued, queued, audit("running", "measuring")]);
    await vi.advanceTimersByTimeAsync(20_000);
    // 0, +1000 (first wait), then 1500, 2250, 3375, 5000 (capped), 5000; then the change resets to 1000.
    expect(asked).toEqual([0, 1000, 2500, 4750, 8125, 13125, 18125]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked.slice(7)).toEqual([23125, 24125]);
  });

  it("stops for good once the audit is done", async () => {
    const { asked, updates } = start([audit("running", "measuring"), audit("done")]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([0, 1000]);
    expect(updates.map((u) => (u.kind === "audit" ? u.audit.status : u.kind))).toEqual(["running", "done"]);
  });

  it("stops for good once the audit failed, or isn't found, or the answer can't be read", async () => {
    for (const final of [
      audit("failed"),
      { kind: "not-found" } as const,
      { kind: "unexpected", status: 500 } as const,
    ]) {
      const { asked, updates } = start([audit("queued"), final]);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(asked).toHaveLength(2);
      expect(updates.at(-1)).toEqual(final);
    }
  });

  it("asks nothing more, and reports nothing, once stopped", async () => {
    const { asked, updates, stop, signals } = start([audit("queued")]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(asked).toEqual([0, 1000]);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([0, 1000]);
    expect(updates).toHaveLength(2);
    expect(signals.every((s) => s.aborted)).toBe(true);
  });

  it("drops an answer that arrives after it was stopped", async () => {
    let answer: (result: AuditResult) => void = () => {};
    const updates: PollUpdate[] = [];
    const stop = pollAudit({
      load: () => new Promise((resolve) => (answer = resolve)),
      onUpdate: (update) => updates.push(update),
    });
    await vi.advanceTimersByTimeAsync(0);
    stop();
    answer(audit("done"));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(updates).toEqual([]);
  });

  it("retries the network with a growing wait, and calls the service unreachable after three failures in a row", async () => {
    const down: AuditResult = { kind: "unreachable" };
    const { asked, updates } = start([down]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([0, NETWORK_RETRY_MS, NETWORK_RETRY_MS * 3]);
    expect(MAX_NETWORK_FAILURES).toBe(3);
    expect(updates).toEqual([down]);
  });

  it("forgives a network failure once the service answers again", async () => {
    const down: AuditResult = { kind: "unreachable" };
    const { updates } = start([audit("queued"), down, down, audit("queued"), down, down, audit("done")]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(updates.map((u) => (u.kind === "audit" ? u.audit.status : u.kind))).toEqual(["queued", "queued", "done"]);
  });

  it("gives up after ten minutes of an audit that never finishes", async () => {
    const { asked, updates } = start([audit("running", "loading-page")]);
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS + 60_000);
    expect(updates.at(-1)).toEqual({ kind: "gave-up" });
    const count = asked.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(count);
    // Roughly one request every five seconds once nothing changes.
    expect(count).toBeGreaterThan(GIVE_UP_MS / MAX_DELAY_MS - 5);
    expect(count).toBeLessThan(GIVE_UP_MS / MAX_DELAY_MS + 10);
  });
});

describe("nextDelay", () => {
  it("is the first delay after a change, and grows by half to the cap without one", () => {
    expect(nextDelay(MAX_DELAY_MS, true)).toBe(FIRST_DELAY_MS);
    expect(nextDelay(1000, false)).toBe(1500);
    expect(nextDelay(4000, false)).toBe(MAX_DELAY_MS);
  });
});

describe("isFinal", () => {
  it("is true for done, failed, not found and unreadable; false while running or when the network failed", () => {
    expect(isFinal(audit("done"))).toBe(true);
    expect(isFinal(audit("failed"))).toBe(true);
    expect(isFinal({ kind: "not-found" })).toBe(true);
    expect(isFinal({ kind: "unexpected", status: 502 })).toBe(true);
    expect(isFinal(audit("queued"))).toBe(false);
    expect(isFinal(audit("running", "measuring"))).toBe(false);
    expect(isFinal({ kind: "unreachable" })).toBe(false);
  });
});

/** A check's answer: its status and each page's status (and stage), as the service sends them. */
function check(status: "running" | "done", pages: [string, string | null][]): CheckResult {
  const parsed = parseCheck({
    id: "00000000-0000-4000-8000-0000000000c1",
    url: "https://example.com/",
    pages: 5,
    status,
    createdAt: "2026-12-09T10:00:00Z",
    foundIn: null,
    stoppedBy: null,
    audits: pages.map(([pageStatus, stage], index) => ({
      id: `page-${index}`,
      url: `https://example.com/${index}/`,
      status: pageStatus,
      stage,
      failure: null,
    })),
  });
  expect(parsed, "the test's check body").not.toBeNull();
  return { kind: "check", check: parsed as Check };
}

function startCheck(answers: CheckResult[]) {
  const asked: number[] = [];
  const updates: CheckPollUpdate[] = [];
  const t0 = Date.now();
  let index = 0;
  const stop = pollCheck({
    load: async () => {
      asked.push(Date.now() - t0);
      const answer = answers[Math.min(index, answers.length - 1)] as CheckResult;
      index += 1;
      return answer;
    },
    onUpdate: (update) => updates.push(update),
  });
  return { asked, updates, stop };
}

describe("pollCheck", () => {
  it("asks again a second after any page moves on or is added, and backs off while nothing changes", async () => {
    const first = check("running", [["running", "measuring"]]);
    const { asked } = startCheck([
      first,
      first,
      check("running", [["done", null]]),
      check("running", [
        ["done", null],
        ["queued", null],
      ]),
      check("running", [
        ["done", null],
        ["running", "loading-page"],
      ]),
    ]);
    await vi.advanceTimersByTimeAsync(6000);
    // 0, +1000; no change: +1500; a page done: +1000; a page added: +1000; a page moved on: +1000.
    expect(asked.slice(0, 6)).toEqual([0, 1000, 2500, 3500, 4500, 5500]);
  });

  it("stops for good once the check is done, and not while its pages are all finished but more may come", async () => {
    const { asked, updates } = startCheck([check("running", [["done", null]]), check("done", [["done", null]])]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([0, 1000]);
    expect(updates.map((u) => (u.kind === "check" ? u.check.status : u.kind))).toEqual(["running", "done"]);
  });

  it("stops for good on not found or an answer it can't read, and calls the service unreachable after three failures", async () => {
    for (const final of [{ kind: "not-found" } as const, { kind: "unexpected", status: 500 } as const]) {
      const { asked, updates } = startCheck([check("running", [["queued", null]]), final]);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(asked).toHaveLength(2);
      expect(updates.at(-1)).toEqual(final);
    }
    const down = startCheck([{ kind: "unreachable" }]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(down.asked).toEqual([0, NETWORK_RETRY_MS, NETWORK_RETRY_MS * 3]);
    expect(down.updates).toEqual([{ kind: "unreachable" }]);
  });

  it("waits twenty minutes, longer than for one page, before giving up on a check that never finishes", async () => {
    expect(CHECK_GIVE_UP_MS).toBeGreaterThan(GIVE_UP_MS);
    const { updates } = startCheck([check("running", [["running", "loading-page"]])]);
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS + 60_000);
    expect(updates.some((u) => u.kind === "gave-up")).toBe(false);
    await vi.advanceTimersByTimeAsync(CHECK_GIVE_UP_MS - GIVE_UP_MS);
    expect(updates.at(-1)).toEqual({ kind: "gave-up" });
  });
});

describe("a status request that never answers", () => {
  it("is cut off after the deadline, counts as the network failing, and three of them say the scanner is down", async () => {
    const asked: number[] = [];
    const signals: AbortSignal[] = [];
    const updates: CheckPollUpdate[] = [];
    const t0 = Date.now();
    pollCheck({
      // A connection that never answers, even when aborted (the deadline must not rely on it).
      load: (signal) => {
        asked.push(Date.now() - t0);
        signals.push(signal);
        return new Promise<CheckResult>(() => {});
      },
      onUpdate: (update) => updates.push(update),
    });
    await vi.advanceTimersByTimeAsync(REQUEST_DEADLINE_MS - 1);
    expect(signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signals[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    // Each request waits out the deadline, then the usual growing retry.
    expect(asked).toEqual([0, REQUEST_DEADLINE_MS + NETWORK_RETRY_MS, 2 * REQUEST_DEADLINE_MS + NETWORK_RETRY_MS * 3]);
    expect(updates).toEqual([{ kind: "unreachable" }]);
  });

  it("is cut off the same way for an audit, which otherwise polls as before", async () => {
    const updates: PollUpdate[] = [];
    pollAudit({ load: () => new Promise<AuditResult>(() => {}), onUpdate: (update) => updates.push(update) });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(updates).toEqual([{ kind: "unreachable" }]);
  });

  it("leaves an answer that comes in time alone, and keeps going", async () => {
    const { updates } = startCheck([check("running", [["queued", null]]), check("done", [["done", null]])]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(updates.map((u) => u.kind)).toEqual(["check", "check"]);
  });
});

describe("isCheckFinal and checkKey", () => {
  it("is final for done, not found and unreadable; not while running or when the network failed", () => {
    expect(isCheckFinal(check("done", [["done", null]]))).toBe(true);
    expect(isCheckFinal({ kind: "not-found" })).toBe(true);
    expect(isCheckFinal({ kind: "unexpected", status: 502 })).toBe(true);
    expect(isCheckFinal(check("running", [["failed", null]]))).toBe(false);
    expect(isCheckFinal({ kind: "unreachable" })).toBe(false);
  });

  it("changes when the check, a page's status or stage, or the number of pages does", () => {
    const keys = [
      checkKey(check("running", [["running", "loading-page"]])),
      checkKey(check("running", [["running", "measuring"]])),
      checkKey(check("running", [["done", null]])),
      checkKey(
        check("running", [
          ["done", null],
          ["queued", null],
        ]),
      ),
      checkKey(
        check("done", [
          ["done", null],
          ["queued", null],
        ]),
      ),
      checkKey({ kind: "not-found" }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(checkKey(check("running", [["done", null]]))).toBe(keys[2]);
  });
});
