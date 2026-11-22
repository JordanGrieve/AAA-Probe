// Polls GET /v1/audits/{id} until the audit is finished, for the scan progress page. Plain
// logic that takes its clock as an option, so tests/unit/scan-poll.test.ts runs it with fake timers.
//
// - The first request goes at once. While the audit moves, it is asked again after
//   FIRST_DELAY_MS; each answer that brings no change waits 1.5 times longer, up to
//   MAX_DELAY_MS. A scan takes 5 to 40 seconds, so this answers quickly without hammering.
// - It stops for good on done, failed, not found or an answer it can't read, and when stopped.
// - The network failing is retried with a growing wait. After MAX_NETWORK_FAILURES in a row the
//   service is taken to be down ("unreachable").
// - After GIVE_UP_MS it stops and says so: the service fails an audit after 120 seconds, so an
//   audit still running long after that will not finish while the page waits.
import type { AuditResult } from "./scan-api";

export const FIRST_DELAY_MS = 1000;
export const MAX_DELAY_MS = 5000;
export const BACK_OFF = 1.5;
export const NETWORK_RETRY_MS = 2000;
export const MAX_NETWORK_FAILURES = 3;
export const GIVE_UP_MS = 10 * 60 * 1000;

export type PollUpdate = AuditResult | { kind: "gave-up" };

export interface Clock {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  now: () => number;
}

const realClock: Clock = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

export interface PollOptions {
  /** One request. The signal is aborted when polling stops. */
  load: (signal: AbortSignal) => Promise<AuditResult>;
  /** Every answer worth showing: each audit, and the final result. Never called after stop. */
  onUpdate: (update: PollUpdate) => void;
  clock?: Clock;
}

/** True when polling should stop after this answer. */
export function isFinal(result: AuditResult): boolean {
  if (result.kind !== "audit") return result.kind !== "unreachable";
  return result.audit.status === "done" || result.audit.status === "failed";
}

/** The wait before the next request, after an answer that did or didn't change anything. */
export function nextDelay(previous: number, changed: boolean): number {
  return changed ? FIRST_DELAY_MS : Math.min(MAX_DELAY_MS, Math.round(previous * BACK_OFF));
}

/** Starts polling and returns the function that stops it. */
export function pollAudit({ load, onUpdate, clock = realClock }: PollOptions): () => void {
  const started = clock.now();
  const controller = new AbortController();
  let stopped = false;
  let timer: unknown = null;
  let delay = FIRST_DELAY_MS;
  let lastKey: string | null = null;
  let networkFailures = 0;

  function stop() {
    if (stopped) return;
    stopped = true;
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
    controller.abort();
  }

  function schedule(ms: number) {
    timer = clock.setTimeout(() => {
      timer = null;
      void tick();
    }, ms);
  }

  async function tick() {
    const result = await load(controller.signal);
    // An answer that arrives after stop (the page was left) is dropped.
    if (stopped) return;
    if (result.kind === "unreachable") {
      networkFailures += 1;
      if (networkFailures >= MAX_NETWORK_FAILURES) {
        onUpdate(result);
        stop();
        return;
      }
      schedule(NETWORK_RETRY_MS * 2 ** (networkFailures - 1));
      return;
    }
    networkFailures = 0;
    onUpdate(result);
    if (isFinal(result)) {
      stop();
      return;
    }
    if (clock.now() - started >= GIVE_UP_MS) {
      onUpdate({ kind: "gave-up" });
      stop();
      return;
    }
    const key = result.kind === "audit" ? `${result.audit.status}/${result.audit.stage}` : result.kind;
    delay = lastKey === null ? FIRST_DELAY_MS : nextDelay(delay, key !== lastKey);
    lastKey = key;
    schedule(delay);
  }

  schedule(0);
  return stop;
}
