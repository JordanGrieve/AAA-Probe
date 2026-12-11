"use client";

// Starting a hosted scan: POST the address with the bot check's token (lib/scan-api.ts,
// useBotCheck.tsx), then go to its progress page (or, for several pages, the check's). Used
// by the landing page's scan box and by "Scan again" after a scan fails. A refusal stays on the
// page, as a problem the caller shows next to its control.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { checkHref, scanHref } from "@/lib/links";
import { addressToScan, submitScan } from "@/lib/scan-api";
import {
  BOT_CHECK_FAILED,
  INVALID_PAGES,
  SCAN_NEEDS_TICK,
  SCAN_STARTING,
  SCAN_UNREACHABLE,
  rateLimitedText,
  refusedText,
} from "@/lib/words";
import type { BotCheck, BotCheckSlot } from "./useBotCheck";

export type ScanProblem =
  | { kind: "empty" }
  | { kind: "refused"; text: string }
  | { kind: "rate-limited"; text: string }
  | { kind: "bot-check"; text: string }
  /** The number of pages asked for was refused: not the address's fault, so the box isn't marked. */
  | { kind: "invalid-pages"; text: string }
  | { kind: "unreachable" }
  | { kind: "unexpected"; status: number };

/** True for problems with the address itself, which the person fixes in the box. */
export function isAddressProblem(problem: ScanProblem | null): boolean {
  return problem?.kind === "empty" || problem?.kind === "refused";
}

/** `botCheck` gives each scan its Turnstile token, and is reset after every answer (tokens work once). */
export function useScanSubmit(api: string, botCheck: BotCheck) {
  const router = useRouter();
  const [problem, setProblem] = useState<ScanProblem | null>(null);
  const [busy, setBusy] = useState(false);
  // Counts the answers, so the same problem twice is still announced twice (see ScanProblemText).
  const [answers, setAnswers] = useState(0);
  const sending = useRef(false);

  /** `pages` above 1 asks for a check of that many pages of the site, which has its own page (/check/). */
  async function start(typed: string, pages = 1): Promise<ScanProblem | null> {
    if (sending.current) return null;
    const url = addressToScan(typed);
    let next: ScanProblem | null = null;
    if (url === null) {
      next = { kind: "empty" };
    } else {
      sending.current = true;
      setBusy(true);
      setProblem(null);
      const token = await botCheck.token();
      const result = await submitScan(api, url, fetch, token, pages);
      botCheck.reset();
      sending.current = false;
      setBusy(false);
      if (result.kind === "started") {
        // A service that started no check (one from before checks) still scans the first page.
        router.push(result.check === null ? scanHref(result.id) : checkHref(result.check));
        return null;
      }
      if (result.kind === "refused") next = { kind: "refused", text: result.message ?? refusedText(result.code) };
      else if (result.kind === "rate-limited") {
        next = { kind: "rate-limited", text: rateLimitedText(result.retryAfterSeconds, result.limit) };
      } else if (result.kind === "bot-check") next = { kind: "bot-check", text: result.message ?? BOT_CHECK_FAILED };
      else if (result.kind === "invalid-pages") next = { kind: "invalid-pages", text: result.message ?? INVALID_PAGES };
      else next = result;
    }
    setProblem(next);
    setAnswers((n) => n + 1);
    return next;
  }

  return { start, problem, busy, answers };
}

/**
 * Under a scan button: Cloudflare's bot check (empty unless Cloudflare needs a box ticked,
 * lib/turnstile.ts), then the alert saying why the scan didn't start. The alert is always in the
 * page, so screen readers know it before it speaks; `answers` makes the same problem twice a new
 * paragraph, so it is announced again. Point the control's aria-describedby at `id` when there
 * is a problem.
 */
export function ScanProblemAlert({
  id,
  problem,
  answers,
  busy,
  botSlot,
  botAsks,
}: {
  id: string;
  problem: ScanProblem | null;
  answers: number;
  /** A scan is being sent: said once, as the button's own change isn't. */
  busy: boolean;
  botSlot: BotCheckSlot;
  /** Cloudflare is showing its checkbox, which has to be ticked. */
  botAsks: boolean;
}) {
  return (
    <>
      <p role="status" className="visually-hidden">
        {botAsks && busy ? SCAN_NEEDS_TICK : busy ? SCAN_STARTING : ""}
      </p>
      <div ref={botSlot} className="bot-check" />
      <div role="alert" id={id} className={problem === null ? undefined : "problem scan-problem"}>
        {problem !== null && (
          <p key={answers}>
            <ScanProblemText problem={problem} />
          </p>
        )}
      </div>
    </>
  );
}

/** What went wrong, in words, with somewhere to go when the scanner can't be reached. */
export function ScanProblemText({ problem }: { problem: ScanProblem }) {
  switch (problem.kind) {
    case "empty":
      return <>Enter the address of the page to scan.</>;
    case "refused":
    case "rate-limited":
    case "bot-check":
    case "invalid-pages":
      return <>{problem.text}</>;
    case "unreachable":
      return <>{SCAN_UNREACHABLE} The scan didn&rsquo;t start. Try again in a few minutes.</>;
    case "unexpected":
      return (
        <>
          The scanner gave an answer WCAG Checker couldn&rsquo;t read (HTTP {problem.status}), so the scan didn&rsquo;t
          start. Try again in a few minutes.
        </>
      );
  }
}
