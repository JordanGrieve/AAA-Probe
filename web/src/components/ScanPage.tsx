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
import { SiteLink } from "./ui/SiteLink";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { EXAMPLE_PATH, permalinkHref, scanHref } from "@/lib/links";
import { auditViewPage, failureCode, getAudit, progressStep, type Audit } from "@/lib/scan-api";
import { reportTitle, shownAddress } from "@/lib/overview";
import { REPORT_KEPT_DAYS } from "@/lib/privacy";
import { pollAudit } from "@/lib/scan-poll";
import type { ViewPage } from "@/lib/view-page";
import {
  SCAN_FAILURES,
  SCAN_FAILURE_OPTIONS,
  SCAN_STEPS,
  SCAN_STEP_NOTES,
  SCAN_STOPS,
  SCAN_UNREACHABLE,
} from "@/lib/words";
import { ReportView } from "./ReportView";
import { useViewState } from "./useAddress";
import { useBotCheck } from "./useBotCheck";
import { useDocumentTitle } from "./useDocumentTitle";
import { Button, ButtonLink } from "./ui/Button";
import { ScanBand, ScanCount } from "./ScanBand";
import { Pause } from "./ui/Pause";
import { Unavailable } from "./ui/Unavailable";
import { ScanProblemAlert, useScanSubmit } from "./useScanSubmit";

type Mode = "scan" | "permalink";

const FAILURE_REASON_ID = "scan-failure-reason";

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
      <ScanBand>
        <h1>Hosted scan</h1>
        <Unavailable>
          The hosted scan isn&rsquo;t available on this site yet, so there is no scan to show.{" "}
          <SiteLink href={EXAMPLE_PATH}>See an example report</SiteLink>.
        </Unavailable>
      </ScanBand>
    );
  }
  // The query is only known in the browser: the build writes the fallback, and the browser
  // fills in the rest (useSearchParams needs this Suspense boundary in a static export).
  return (
    <Suspense
      fallback={
        <div className="scan-page">
          <ScanBand>
            <h1>{mode === "scan" ? "Scanning a page" : "Scan report"}</h1>
          </ScanBand>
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
      <ScanBand>
        <h1>No scan named</h1>
        <Unavailable>
          This address doesn&rsquo;t say which scan to show: it should end in <code>?id=</code> and the scan&rsquo;s id.{" "}
          <SiteLink href="/">Start a scan on the home page</SiteLink>.
        </Unavailable>
      </ScanBand>
    );
  }
  return (
    <AuditView
      key={`${id}/${attempt}`}
      api={api}
      id={id}
      mode={mode}
      retried={attempt > 0}
      onTryAgain={() => setAttempt((n) => n + 1)}
    />
  );
}

function AuditView({
  api,
  id,
  mode,
  retried,
  onTryAgain,
}: {
  api: string;
  id: string;
  mode: Mode;
  /** Opened by "Try again": the button that had focus is gone with the view before. */
  retried: boolean;
  onTryAgain: () => void;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "waiting" });
  // Whether the person is waiting on this page (it showed progress, or they asked it to try
  // again): only then does a finished scan take focus. Opening a permalink is an ordinary page load.
  const [watched, setWatched] = useState(retried);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (retried) heading.current?.focus();
  }, [retried]);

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

  // Focus moved to the heading says how it ended, so the live region empties rather than saying
  // the same again (some screen readers would read both).
  const live = ended && watched ? "" : liveText(state, mode);
  // The tab's name follows what the page shows: a scan watched to its end is a report by then.
  useDocumentTitle(
    state.kind === "done" && state.page.report !== null ? reportTitle(state.page.report) : headingText(state, mode),
  );

  const done = state.kind === "done";
  // Nothing on screen moves from one state to the next (no layout shift): the outer box keeps
  // its place and width in every state and is at least a window tall (globals.css), so the
  // footer starts below the window; the page's address comes after the live line, so its arrival
  // moves nothing already drawn; and once the report shows, what held the progress is visually
  // hidden, not moved under it.
  return (
    <div className="scan-page">
      {done && <ScanReport audit={state.audit} page={state.page} headingRef={heading} api={api} />}
      {/* The band is the same element in every state, so the live region in it is never
          remounted: screen readers announce changes to a region they already know. Once the scan
          is done the report is drawn above it, and the band is visually hidden: it holds only the
          live region, for screen readers. */}
      <div className={done ? "visually-hidden" : "band band-deep scan-band"}>
        <div className="container">
          {!done && (
            // A failed scan's reason describes the heading: focus comes here as the scan fails, and
            // the next Tab would go past the reason, which is in the list below (NVDA, 2026-12-10).
            // Its key: how a scan ended is a new heading, so after "Try again", where the old one had
            // focus, focus moves to it and it is read out.
            <h1
              key={ended ? "heading-ended" : "heading-running"}
              ref={heading}
              tabIndex={-1}
              aria-describedby={state.kind === "failed" ? FAILURE_REASON_ID : undefined}
            >
              {headingText(state, mode)}
            </h1>
          )}
          {/* Said once per change: its text only changes when the step or the outcome does. */}
          <p
            aria-live="polite"
            aria-atomic="true"
            className={state.kind === "progress" || state.kind === "waiting" ? "scan-live" : "visually-hidden"}
          >
            {live}
          </p>
          {/* Drawn afresh when the scan ends (failed, not found and the rest), where the live
              line above leaves the page: new, rather than moved up into its place. */}
          <div key={state.kind === "waiting" || state.kind === "progress" ? "running" : "ended"}>
            {(state.kind === "progress" || state.kind === "failed") && (
              <p className="scan-url">
                Page: <span className="url">{shownAddress(state.audit.url)}</span>
              </p>
            )}
            <Body state={state} api={api} id={id} onTryAgain={onTryAgain} />
          </div>
        </div>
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
      return "The scan is done. The report is on this page.";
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
        <div className="scan-columns">
          <Steps current={progressStep(state.audit)} />
          <div>
            <ScanCount of={SCAN_STEPS.length} count={progressStep(state.audit)} what="steps done" />
            <p className="scan-note">
              A scan usually takes about 30 seconds. The first one after a quiet spell can take longer, while the
              scanner starts up.
            </p>
            <p>
              Keep this page open: the report opens here when the scan is done. To come back to it later, keep{" "}
              <SiteLink href={permalinkHref(id)}>the link to this scan&rsquo;s report</SiteLink>.
            </p>
          </div>
        </div>
      );
    case "failed":
      return <Failed audit={state.audit} api={api} />;
    case "not-found":
      return (
        <Unavailable>
          The scanner has no scan with this id. The link may be mistyped or cut short, or the scan may be more than{" "}
          {REPORT_KEPT_DAYS} days old: the scanner keeps each scan for {REPORT_KEPT_DAYS} days.{" "}
          <SiteLink href="/">Start a new scan</SiteLink>.
        </Unavailable>
      );
    case "unreachable":
      return (
        <Unavailable action={<Button onClick={onTryAgain}>Try again</Button>}>
          {SCAN_UNREACHABLE} It may be down for a moment, so try again in a few minutes. Meanwhile you can{" "}
          <SiteLink href={EXAMPLE_PATH}>see an example report</SiteLink>.
        </Unavailable>
      );
    case "gave-up":
      return (
        <Unavailable action={<Button onClick={onTryAgain}>Check again</Button>}>
          The scanner hasn&rsquo;t finished after ten minutes, so this page has stopped asking. The scanner stops any
          scan that runs much longer than two minutes, so something has gone wrong.
        </Unavailable>
      );
    case "unexpected":
      return (
        <Unavailable action={<Button onClick={onTryAgain}>Try again</Button>}>
          The scanner answered with something WCAG Checker couldn&rsquo;t read (HTTP {state.status}).
        </Unavailable>
      );
  }
}

/** The four steps, the current one marked by its shape, and in words for a screen reader. */
function Steps({ current }: { current: number }) {
  return (
    <ol className="scan-steps" aria-label="Progress">
      {SCAN_STEPS.map((label, index) => {
        const status = index < current ? "done" : index === current ? "now" : "waiting";
        return (
          <Step key={label} status={status} label={label} note={status === "done" ? undefined : SCAN_STEP_NOTES[label]}>
            {status === "done" ? "done" : status === "now" ? "now" : "next"}
          </Step>
        );
      })}
    </ol>
  );
}

/**
 * One step: a shape for its status (a tick, a ring, a cross, an empty circle), and words that say
 * it too. A failed scan's are shown (where it stopped); the rest are for screen readers only, as
 * the shape says it to everyone else (Jordan's choice, 11 December 2026).
 */
function Step({
  status,
  label,
  children,
  note,
  reason,
}: {
  status: "done" | "now" | "waiting" | "stopped" | "skipped";
  label: string;
  children: string;
  /** What the scanner is doing in it. */
  note?: string | undefined;
  reason?: string;
}) {
  return (
    <li className={`scan-step scan-step-${status}`} aria-current={status === "now" ? "step" : undefined}>
      <span className="scan-step-marker" aria-hidden="true" />
      <span className="scan-step-text">
        <span className="scan-step-name">{label}</span>{" "}
        <span className={status === "stopped" || status === "skipped" ? "scan-step-status" : "visually-hidden"}>
          ({children})
        </span>
        {note !== undefined && (
          <>
            {" "}
            <span className="scan-step-note">{note}</span>
          </>
        )}
        {reason !== undefined && (
          <>
            {" "}
            <span id={FAILURE_REASON_ID} className="scan-step-reason" data-testid="failure-sentence">
              {reason}
            </span>
          </>
        )}
      </span>
    </li>
  );
}

/**
 * A failed scan: the progress list as far as it got, with why it stopped inside the step it stopped
 * at, then what the person can do and the two ways to scan. The scanner's own message repeats the
 * reason in its words, so it waits in a disclosure.
 */
function Failed({ audit, api }: { audit: Audit; api: string }) {
  const code = failureCode(audit);
  const stops = SCAN_STOPS[code];
  const message = audit.failure?.message.trim() ?? "";
  return (
    <div className="scan-columns">
      <ol className="scan-steps" aria-label="How far the scan got">
        {stops.done.map((label) => (
          <Step key={label} status="done" label={label}>
            done
          </Step>
        ))}
        <Step status="stopped" label={stops.stopped} reason={SCAN_FAILURES[code]}>
          stopped here
        </Step>
        {stops.notDone.map((label) => (
          <Step key={label} status="skipped" label={label}>
            not done
          </Step>
        ))}
      </ol>
      <div>
        <h2 className="scan-options-heading">What you can do</h2>
        <ol className="scan-options">
          {SCAN_FAILURE_OPTIONS[code].map(({ title, detail }) => (
            <li key={title}>
              <span className="scan-option-title">
                {title}
                <Pause />
              </span>
              <span className="scan-option-detail">{detail}</span>
            </li>
          ))}
        </ol>
        <ScanAgain api={api} url={audit.url}>
          <ButtonLink href="/" variant="on-deep">
            Scan a different address
          </ButtonLink>
        </ScanAgain>
        {message !== "" && (
          <details className="scan-said">
            <summary>What the scanner said</summary>
            <p className="url">{message}</p>
          </details>
        )}
      </div>
    </div>
  );
}

/** "Scan again": sends the same address again, saying next to the button if the scanner refuses. */
function ScanAgain({ api, url, children }: { api: string; url: string; children?: React.ReactNode }) {
  const [botSlot, botCheck, botAsks] = useBotCheck();
  const { start, problem, busy, answers } = useScanSubmit(api, botCheck);
  return (
    <div className="scan-again">
      <p className="scan-actions">
        {children}
        <Button
          variant="primary"
          aria-disabled={busy ? true : undefined}
          aria-describedby={problem === null ? undefined : "scan-again-problem"}
          onClick={() => void start(url)}
        >
          {busy ? "Starting the scan…" : "Scan again"}
        </Button>
      </p>
      <ScanProblemAlert
        id="scan-again-problem"
        problem={problem}
        answers={answers}
        busy={busy}
        botSlot={botSlot}
        botAsks={botAsks}
      />
    </div>
  );
}

/** A finished scan's report, drawn by ReportView as the example reports are. */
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
      actions={<ScanAgain api={api} url={audit.url} />}
    />
  );
}
