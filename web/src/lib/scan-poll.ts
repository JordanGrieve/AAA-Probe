// Polls GET /v1/audits/{id} until the audit is finished, for the scan progress page, and GET
// /v1/checks/{id} until the check is, for a check of several pages. Plain logic that takes its
// clock as an option, so tests/unit/scan-poll.test.ts runs it with fake timers.
//
// - The first request goes at once. While the answer moves, it is asked again after
//   FIRST_DELAY_MS; each answer that brings no change waits 1.5 times longer, up to
//   MAX_DELAY_MS. A scan takes 5 to 40 seconds, so this answers quickly without hammering.
// - It stops for good on finished, not found or an answer it can't read, and when stopped.
// - The network failing is retried with a growing wait. After MAX_NETWORK_FAILURES in a row the
//   service is taken to be down ("unreachable"). A request with no answer after
//   REQUEST_DEADLINE_MS counts as one of those failures, so a stalled connection ends too.
// - After GIVE_UP_MS it stops and says so: the service fails an audit after 120 seconds, so an
//   audit still running long after that will not finish while the page waits. A check scans up to
//   five pages one after another, each with its own 120 seconds and its own wait in the queue, so
//   it is given CHECK_GIVE_UP_MS.
import type { AuditResult, CheckResult } from "./scan-api";

export const FIRST_DELAY_MS = 1000;
export const MAX_DELAY_MS = 5000;
const BACK_OFF = 1.5;
export const NETWORK_RETRY_MS = 2000;
export const MAX_NETWORK_FAILURES = 3;
export const GIVE_UP_MS = 10 * 60 * 1000;
export const CHECK_GIVE_UP_MS = 20 * 60 * 1000;
/** How long one status request may take before it counts as the network failing. */
export const REQUEST_DEADLINE_MS = 30 * 1000;

export type PollUpdate = AuditResult | { kind: "gave-up" };
export type CheckPollUpdate = CheckResult | { kind: "gave-up" };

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

export interface PollOptions<R> {
  /** One request. The signal is aborted when polling stops. */
  load: (signal: AbortSignal) => Promise<R>;
  /** Every answer worth showing: each one read, and the final result. Never called after stop. */
  onUpdate: (update: R | { kind: "gave-up" }) => void;
  clock?: Clock;
}

/** True when polling an audit should stop after this answer. */
export function isFinal(result: AuditResult): boolean {
  if (result.kind !== "audit") return result.kind !== "unreachable";
  return result.audit.status === "done" || result.audit.status === "failed";
}

/** True when polling a check should stop after this answer: every page it will have is finished. */
export function isCheckFinal(result: CheckResult): boolean {
  if (result.kind !== "check") return result.kind !== "unreachable";
  return result.check.status === "done";
}

/**
 * What a check's answer shows, as one string: it changes when the check or any page moves on, or
 * a page is added, so the poller asks again soon after each.
 */
export function checkKey(result: CheckResult): string {
  if (result.kind !== "check") return result.kind;
  const pages = result.check.audits.map((audit) => `${audit.id}:${audit.status}/${audit.stage}`);
  return `${result.check.status}|${pages.join(",")}`;
}

/** The wait before the next request, after an answer that did or didn't change anything. */
export function nextDelay(previous: number, changed: boolean): number {
  return changed ? FIRST_DELAY_MS : Math.min(MAX_DELAY_MS, Math.round(previous * BACK_OFF));
}

/** Starts polling an audit and returns the function that stops it. */
export function pollAudit(options: PollOptions<AuditResult>): () => void {
  return poll(options, {
    final: isFinal,
    key: (result) => (result.kind === "audit" ? `${result.audit.status}/${result.audit.stage}` : result.kind),
    giveUpMs: GIVE_UP_MS,
    unreachable: { kind: "unreachable" },
  });
}

/** Starts polling a check and returns the function that stops it. */
export function pollCheck(options: PollOptions<CheckResult>): () => void {
  return poll(options, {
    final: isCheckFinal,
    key: checkKey,
    giveUpMs: CHECK_GIVE_UP_MS,
    unreachable: { kind: "unreachable" },
  });
}

/** What tells one kind of answer from another: when to stop, what counts as a change, and how long to wait. */
interface Rules<R> {
  final: (result: R) => boolean;
  key: (result: R) => string;
  giveUpMs: number;
  /** The answer a request that went past REQUEST_DEADLINE_MS counts as: the network failing. */
  unreachable: R;
}

function poll<R extends { kind: string }>({ load, onUpdate, clock = realClock }: PollOptions<R>, rules: Rules<R>) {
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

  /**
   * One request, with its own deadline: a request that stalls (a connection that never answers)
   * is aborted after REQUEST_DEADLINE_MS and counts as the network failing, so the failures add up
   * to "unreachable" and the poll never waits for ever short of its give-up check. Stopping the
   * poll aborts it too.
   */
  async function ask(): Promise<R> {
    const request = new AbortController();
    const abort = () => request.abort();
    controller.signal.addEventListener("abort", abort, { once: true });
    let deadline: unknown = null;
    const late = new Promise<R>((resolve) => {
      deadline = clock.setTimeout(() => {
        request.abort();
        resolve(rules.unreachable);
      }, REQUEST_DEADLINE_MS);
    });
    try {
      return await Promise.race([load(request.signal), late]);
    } finally {
      clock.clearTimeout(deadline);
      controller.signal.removeEventListener("abort", abort);
      // The request is over, whichever way: nothing more may arrive on it.
      request.abort();
    }
  }

  async function tick() {
    const result = await ask();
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
    if (rules.final(result)) {
      stop();
      return;
    }
    if (clock.now() - started >= rules.giveUpMs) {
      onUpdate({ kind: "gave-up" });
      stop();
      return;
    }
    const key = rules.key(result);
    delay = lastKey === null ? FIRST_DELAY_MS : nextDelay(delay, key !== lastKey);
    lastKey = key;
    schedule(delay);
  }

  schedule(0);
  return stop;
}
