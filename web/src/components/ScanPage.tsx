"use client";

// A hosted scan, by its id in the address: the progress page (/scan/?id=) and the report's
// permalink (/r/?id=) are this one component.
//
// - /scan/ polls the API (lib/scan-poll.ts) and shows Queued, Starting browser, Loading page and
//   Measuring, with the current step marked in words as well as by its look. A polite live
//   region says each new step once, not on every poll. When the scan is done the report opens
//   in place and the address becomes /r/?id= (history replace), so the address bar holds the
//   link to share, a reload doesn't show progress again, and Back goes where the person came from.
// - /r/ fetches the audit once. A finished one is shown; one still running sends the person to
//   /scan/ to watch it.
// - Failed, not found and the scanner being down each say so plainly (HANDOFF §13: "degrades
//   gracefully"), with somewhere to go next.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { showPages } from "@/lib/decision-store";
import { EXAMPLE_PATH, VIEWER_PATH, permalinkHref, scanHref } from "@/lib/links";
import { auditViewPage, failureCode, getAudit, progressStep, type Audit } from "@/lib/scan-api";
import { pollAudit } from "@/lib/scan-poll";
import type { ViewPage } from "@/lib/view-page";
import { SCAN_FAILURES, SCAN_STEPS, SCAN_UNREACHABLE } from "@/lib/words";
import { DownloadReport } from "./DownloadReport";
import { ReportView } from "./ReportView";
import { useViewState } from "./useAddress";
import { useBotCheck } from "./useBotCheck";
import { ScanProblemText, useScanSubmit } from "./useScanSubmit";

type Mode = "scan" | "permalink";

type State =
  | { kind: "waiting" }
  | { kind: "progress"; audit: Audit }
  | { kind: "done"; audit: Audit; page: ViewPage }
  | { kind: "failed"; audit: Audit }
  | { kind: "not-found" }
  | { kind: "unreachable" }
  | { kind: "gave-up" }
  | { kind: "unexpected"; status: number };

export function ScanPage({ api, mode }: { api: string | null; mode: Mode }) {
  if (api === null) {
    return (
      <div className="page page-narrow">
        <div className="card scan-card scan-card-unavailable">
          <h1>Hosted scan</h1>
          <p className="unavailable">
            The hosted scan isn&rsquo;t available on this site yet, so there is no scan to show.{" "}
            <Link href={EXAMPLE_PATH}>See an example report</Link>, or{" "}
            <Link href={VIEWER_PATH}>open a report file</Link>.
          </p>
        </div>
      </div>
    );
  }
  // The query is only known in the browser: the build writes the fallback, and the browser
  // fills in the rest (useSearchParams needs this Suspense boundary in a static export).
  return (
    <Suspense
      fallback={
        <div className="page page-narrow">
          <div className="card scan-card">
            <h1>{mode === "scan" ? "Scanning a page" : "Scan report"}</h1>
          </div>
        </div>
      }
    >
      <ScanById api={api} mode={mode} />
    </Suspense>
  );
}

function ScanById({ api, mode }: { api: string; mode: Mode }) {
  // Next.js's own view of the query, which changes together with the page on navigation.
  const id = useSearchParams().get("id")?.trim() ?? "";
  // "Try again" starts the polling afresh.
  const [attempt, setAttempt] = useState(0);
  if (id === "") {
    return (
      <div className="page page-narrow">
        <div className="card scan-card scan-card-unavailable">
          <h1>No scan named</h1>
          <p className="unavailable">
            This address doesn&rsquo;t say which scan to show: it should end in <code>?id=</code> and the scan&rsquo;s
            id. <Link href="/">Start a scan on the home page</Link>.
          </p>
        </div>
      </div>
    );
  }
  return (
    <AuditView key={`${id}/${attempt}`} api={api} id={id} mode={mode} onTryAgain={() => setAttempt((n) => n + 1)} />
  );
}

function AuditView({ api, id, mode, onTryAgain }: { api: string; id: string; mode: Mode; onTryAgain: () => void }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "waiting" });
  // Whether this page showed progress: only then does a finished scan take focus, as the
  // person is waiting on this page. Opening a permalink is an ordinary page load.
  const [watched, setWatched] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    return pollAudit({
      load: (signal) => getAudit(api, id, fetch, signal),
      onUpdate: (update) => {
        if (update.kind !== "audit") {
          setState(update);
          return;
        }
        const audit = update.audit;
        if (audit.status === "done") {
          setState({ kind: "done", audit, page: auditViewPage(api, audit) });
          if (mode === "scan") {
            // Next.js keeps its router in step with a replaceState given its own state (null here).
            window.history.replaceState(null, "", `${permalinkHref(id)}${window.location.hash}`);
          }
        } else if (audit.status === "failed") {
          setState({ kind: "failed", audit });
        } else if (mode === "permalink") {
          // Not finished: watch it on the progress page. Leaving this page stops the polling.
          router.replace(scanHref(id));
        } else {
          setWatched(true);
          setState({ kind: "progress", audit });
        }
      },
    });
  }, [api, id, mode, router]);

  // A scan that ends while being watched moves focus to what it ended with.
  const ended = state.kind !== "waiting" && state.kind !== "progress";
  useEffect(() => {
    if (ended && watched) heading.current?.focus();
  }, [ended, watched]);

  const live = liveText(state, mode);
  const url = state.kind === "progress" || state.kind === "done" || state.kind === "failed" ? state.audit.url : null;

  return (
    <div className={state.kind === "done" ? "scan-page scan-page-done" : "scan-page page page-narrow"}>
      {/* One wrapper in every state, so the live region below stays the same element and is
          never remounted: screen readers announce changes to a region they already know. */}
      <div className={state.kind === "done" ? "scan-result" : `card scan-card scan-card-${state.kind}`}>
        {state.kind === "done" ? (
          <ScanReport audit={state.audit} page={state.page} headingRef={heading} api={api} />
        ) : (
          <h1 ref={heading} tabIndex={-1}>
            {headingText(state, mode)}
          </h1>
        )}
        {url !== null && state.kind !== "done" && (
          <p className="scan-url">
            Page: <span className="url">{url}</span>
          </p>
        )}
        {/* Said once per change: its text only changes when the step or the outcome does. */}
        <p
          aria-live="polite"
          aria-atomic="true"
          className={state.kind === "progress" || state.kind === "waiting" ? "scan-live" : "visually-hidden"}
        >
          {live}
        </p>
        <Body state={state} api={api} id={id} onTryAgain={onTryAgain} />
      </div>
    </div>
  );
}

function headingText(state: State, mode: Mode): string {
  switch (state.kind) {
    case "waiting":
      return mode === "scan" ? "Scanning a page" : "Scan report";
    case "progress":
      return "Scanning a page";
    case "done":
      return "Scan report";
    case "failed":
      return "The scan didn’t finish";
    case "not-found":
      return "No scan with this id";
    case "unreachable":
      return "The scanner can’t be reached";
    case "gave-up":
      return "The scan is taking longer than it should";
    case "unexpected":
      return "The scanner’s answer couldn’t be read";
  }
}

function liveText(state: State, mode: Mode): string {
  switch (state.kind) {
    case "waiting":
      return mode === "scan" ? "Asking the scanner how the scan is going." : "Fetching the report.";
    case "progress":
      return `Now: ${SCAN_STEPS[progressStep(state.audit)] ?? SCAN_STEPS[3]}.`;
    case "done":
      return "The scan is done. The report is below.";
    case "failed":
      return "The scan didn’t finish.";
    default:
      return headingText(state, mode) + ".";
  }
}

function Body({ state, api, id, onTryAgain }: { state: State; api: string; id: string; onTryAgain: () => void }) {
  switch (state.kind) {
    case "waiting":
    case "done":
      return null;
    case "progress":
      return (
        <>
          <Steps current={progressStep(state.audit)} />
          <p className="scan-note">
            A scan usually takes about 30 seconds. The first one after a quiet spell can take longer, while the scanner
            starts up.
          </p>
          <p>
            Keep this page open: the report opens here when the scan is done. To come back to it later, keep{" "}
            <Link href={permalinkHref(id)}>the link to this scan&rsquo;s report</Link>.
          </p>
        </>
      );
    case "failed":
      return <Failed audit={state.audit} api={api} />;
    case "not-found":
      return (
        <p className="unavailable">
          The scanner has no scan with this id. The link may be mistyped or cut short, or the scan may be more than 30
          days old: the scanner keeps each scan for 30 days. <Link href="/">Start a new scan</Link>.
        </p>
      );
    case "unreachable":
      return (
        <>
          <p className="unavailable">
            {SCAN_UNREACHABLE} It may be down for a moment, so try again in a few minutes. Meanwhile you can{" "}
            <Link href={VIEWER_PATH}>open a report file</Link> you already have.
          </p>
          <p>
            <button type="button" className="button" onClick={onTryAgain}>
              Try again
            </button>
          </p>
        </>
      );
    case "gave-up":
      return (
        <>
          <p className="unavailable">
            The scanner hasn&rsquo;t finished after ten minutes, so this page has stopped asking. The scanner stops any
            scan that runs much longer than two minutes, so something has gone wrong.
          </p>
          <p>
            <button type="button" className="button" onClick={onTryAgain}>
              Check again
            </button>
          </p>
        </>
      );
    case "unexpected":
      return (
        <>
          <p className="unavailable">
            The scanner answered with something WCAG Checker couldn&rsquo;t read (HTTP {state.status}).
          </p>
          <p>
            <button type="button" className="button" onClick={onTryAgain}>
              Try again
            </button>
          </p>
        </>
      );
  }
}

/** The four steps, the current one marked in words ("now") as well as by its look. */
function Steps({ current }: { current: number }) {
  return (
    <ol className="scan-steps" aria-label="Progress">
      {SCAN_STEPS.map((label, index) => {
        const status = index < current ? "done" : index === current ? "now" : "waiting";
        return (
          <li
            key={label}
            className={`scan-step scan-step-${status}`}
            aria-current={status === "now" ? "step" : undefined}
          >
            {/* A shape for each status (a tick, a ring, an empty circle); the words say it too. */}
            <span className="scan-step-marker" aria-hidden="true" />
            <span className="scan-step-label">{label}</span>{" "}
            <span className="scan-step-status">({status === "done" ? "done" : status === "now" ? "now" : "next"})</span>
          </li>
        );
      })}
    </ol>
  );
}

function Failed({ audit, api }: { audit: Audit; api: string }) {
  const message = audit.failure?.message.trim() ?? "";
  return (
    <>
      <p className="failure-sentence" data-testid="failure-sentence">
        {SCAN_FAILURES[failureCode(audit)]}
      </p>
      {message !== "" && (
        <p>
          What the scanner said: <span className="url">{message}</span>
        </p>
      )}
      <ScanAgain api={api} url={audit.url}>
        <Link href="/">Scan a different address</Link>
      </ScanAgain>
    </>
  );
}

/** "Scan again": sends the same address again, saying next to the button if the scanner refuses. */
function ScanAgain({ api, url, children }: { api: string; url: string; children?: React.ReactNode }) {
  const [botSlot, botCheck] = useBotCheck();
  const { start, problem, busy, answers } = useScanSubmit(api, botCheck);
  return (
    <div className="scan-again">
      <p className="scan-actions">
        <button
          type="button"
          className="button button-primary"
          aria-disabled={busy ? true : undefined}
          aria-describedby={problem === null ? undefined : "scan-again-problem"}
          onClick={() => void start(url)}
        >
          {busy ? "Starting the scan…" : "Scan again"}
        </button>
        {children}
      </p>
      {/* Cloudflare's bot check: empty unless Cloudflare needs a box ticked (lib/turnstile.ts). */}
      <div ref={botSlot} className="bot-check" />
      <div role="alert" id="scan-again-problem" className={problem === null ? undefined : "scan-problem"}>
        {problem !== null && (
          <p key={answers}>
            <ScanProblemText problem={problem} />
          </p>
        )}
      </div>
    </div>
  );
}

/** A finished scan's report: the viewer's own ReportView, as for a report opened from a file. */
function ScanReport({
  audit,
  page,
  headingRef,
  api,
}: {
  audit: Audit;
  page: ViewPage;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  api: string;
}) {
  const keep = useMemo((): [string, string][] => [["id", audit.id]], [audit.id]);
  const { view, fragment, changeView, hrefFor } = useViewState(keep);
  // Decisions are kept per page; tell the store which page is on show.
  useEffect(() => {
    showPages(page.report === null ? [] : [page.report.target.requestedUrl]);
  }, [page]);
  // The report's own header says it was scanned by the hosted scanner, and its title is the
  // page's h1; Copy link gives this permalink.
  return (
    <ReportView
      page={page}
      headingRef={headingRef}
      view={view}
      onViewChange={changeView}
      hrefFor={hrefFor}
      fragment={fragment}
      actions={
        <>
          <DownloadReport page={page} />
          <ScanAgain api={api} url={audit.url} />
        </>
      }
    />
  );
}
