// The progress page's poller (lib/scan-poll.ts), on Vitest's fake timers: when it asks, when it
// stops, and that nothing happens after it is stopped.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAudit, type Audit, type AuditResult } from "@/lib/scan-api";
import {
  FIRST_DELAY_MS,
  GIVE_UP_MS,
  MAX_DELAY_MS,
  MAX_NETWORK_FAILURES,
  NETWORK_RETRY_MS,
  isFinal,
  nextDelay,
  pollAudit,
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
