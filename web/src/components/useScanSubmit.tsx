"use client";

// Starting a hosted scan: POST the address (lib/scan-api.ts), then go to its progress page. Used
// by the landing page's scan box and by "Scan again" after a scan fails. A refusal stays on the
// page, as a problem the caller shows next to its control.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { GITHUB_ACTION_URL, VIEWER_PATH, scanHref } from "@/lib/links";
import { addressToScan, submitScan } from "@/lib/scan-api";
import { SCAN_UNREACHABLE, rateLimitedText, refusedText } from "@/lib/words";

export type ScanProblem =
  | { kind: "empty" }
  | { kind: "refused"; text: string }
  | { kind: "rate-limited"; text: string }
  | { kind: "unreachable" }
  | { kind: "unexpected"; status: number };

/** True for problems with the address itself, which the person fixes in the box. */
export function isAddressProblem(problem: ScanProblem | null): boolean {
  return problem?.kind === "empty" || problem?.kind === "refused";
}

export function useScanSubmit(api: string) {
  const router = useRouter();
  const [problem, setProblem] = useState<ScanProblem | null>(null);
  const [busy, setBusy] = useState(false);
  // Counts the answers, so the same problem twice is still announced twice (see ScanProblemText).
  const [answers, setAnswers] = useState(0);
  const sending = useRef(false);

  async function start(typed: string): Promise<ScanProblem | null> {
    if (sending.current) return null;
    const url = addressToScan(typed);
    let next: ScanProblem | null = null;
    if (url === null) {
      next = { kind: "empty" };
    } else {
      sending.current = true;
      setBusy(true);
      setProblem(null);
      const result = await submitScan(api, url);
      sending.current = false;
      setBusy(false);
      if (result.kind === "started") {
        router.push(scanHref(result.id));
        return null;
      }
      if (result.kind === "refused") next = { kind: "refused", text: result.message ?? refusedText(result.code) };
      else if (result.kind === "rate-limited") next = { kind: "rate-limited", text: rateLimitedText(result.retryAfterSeconds) };
      else next = result;
    }
    setProblem(next);
    setAnswers((n) => n + 1);
    return next;
  }

  return { start, problem, busy, answers };
}

/** What went wrong, in words, with somewhere to go when the scanner can't be reached. */
export function ScanProblemText({ problem }: { problem: ScanProblem }) {
  switch (problem.kind) {
    case "empty":
      return <>Enter the address of the page to scan.</>;
    case "refused":
    case "rate-limited":
      return <>{problem.text}</>;
    case "unreachable":
      return (
        <>
          {SCAN_UNREACHABLE} The scan didn&rsquo;t start. You can scan your own pages in GitHub with{" "}
          <a href={GITHUB_ACTION_URL}>the Probe GitHub Action</a>, or <Link href={VIEWER_PATH}>open a report file</Link>{" "}
          you already have.
        </>
      );
    case "unexpected":
      return (
        <>
          The scanner gave an answer Probe couldn&rsquo;t read (HTTP {problem.status}), so the scan didn&rsquo;t start. Try
          again in a few minutes.
        </>
      );
  }
}
