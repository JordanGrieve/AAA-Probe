"use client";

// A check of several pages of one site, by its id in the address: /check/?id=. One address for the
// whole life of the check, so the link to keep is the same while it runs and once it is done.
//
// - While it runs, the poller (lib/scan-poll.ts, pollCheck) asks the API how it is going, and the
//   page lists the pages so far, the address given first and the others as the first page's scan
//   finds them, each with where it has got to in words. A polite live region, never remounted,
//   says each change once (as components/ScanPage.tsx does for one page).
// - Once done, each finished page's report is fetched (lib/scan-api.ts, getAudit) and the overview
//   is drawn from them (lib/check.ts): the totals across the pages, a table with one row per page
//   and a link to its own report (/r/?id=), and "What to fix first" merged across the pages. Each
//   page's full report stays its own page: several reports on one page would share their ids.
// - Not found, the scanner being down and the rest each say so plainly, with somewhere to go next.
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { checkTotals, fetchCheckPages, mergeFixes, type CheckPage as CheckPageResult, type SiteFix } from "@/lib/check";
import { EXAMPLE_PATH, checkHref, permalinkHref } from "@/lib/links";
import { frameLabel, overviewSentence, shownAddress } from "@/lib/overview";
import { failureCode, getCheck, type Check, type CheckAudit } from "@/lib/scan-api";
import { pollCheck } from "@/lib/scan-poll";
import {
  CHECK_GAVE_UP,
  CHECK_HEADINGS,
  CHECK_LIVE,
  CHECK_ROW_STATES,
  CHECK_SENTENCES,
  SCAN_FAILURES,
  SCAN_NOTICE,
  STATE_LABELS,
  TAB_LABELS,
  checkCountedText,
  checkEndedText,
  checkFixMeta,
  checkFixesLead,
  checkHeadline,
  checkPageState,
  checkProgressText,
  checkRunningNote,
  checkUnexpectedText,
  pagesSourceText,
  plural,
  pluralWord,
  stoppedByText,
} from "@/lib/words";
import { FixSamples } from "./FixSamples";
import { ScanBand, ScanCount } from "./ScanBand";
import { useDocumentTitle } from "./useDocumentTitle";
import { Button, ButtonLink } from "./ui/Button";
import { Pause } from "./ui/Pause";
import { SiteLink } from "./ui/SiteLink";
import { LevelTag } from "./ui/Tag";
import { Unavailable } from "./ui/Unavailable";

type State =
  | { kind: "waiting" }
  | { kind: "progress"; check: Check }
  /** Every page is finished: their reports are being fetched. */
  | { kind: "fetching"; check: Check }
  | { kind: "done"; check: Check; pages: CheckPageResult[] }
  | { kind: "not-found" }
  | { kind: "unreachable" }
  | { kind: "gave-up" }
  | { kind: "unexpected"; status: number };

export function CheckPage({ api }: { api: string | null }) {
  if (api === null) {
    return (
      <ScanBand>
        <h1>{CHECK_HEADINGS.running}</h1>
        <Unavailable>
          <LinkedSentence words={CHECK_SENTENCES.unavailable} href={EXAMPLE_PATH} />
        </Unavailable>
      </ScanBand>
    );
  }
  // The query is only known in the browser (useSearchParams needs this boundary in a static export).
  return (
    <Suspense
      fallback={
        <div className="scan-page">
          <ScanBand>
            <h1>{CHECK_HEADINGS.running}</h1>
          </ScanBand>
        </div>
      }
    >
      <CheckById api={api} />
    </Suspense>
  );
}

function CheckById({ api }: { api: string }) {
  const id = useSearchParams().get("id")?.trim() ?? "";
  // "Try again" starts the polling afresh.
  const [attempt, setAttempt] = useState(0);
  if (id === "") {
    return (
      <ScanBand>
        <h1>{CHECK_HEADINGS["no-id"]}</h1>
        <Unavailable>
          <LinkedSentence words={CHECK_SENTENCES.noId} href="/" />
        </Unavailable>
      </ScanBand>
    );
  }
  return (
    <CheckView
      key={`${id}/${attempt}`}
      api={api}
      id={id}
      retried={attempt > 0}
      onTryAgain={() => setAttempt((n) => n + 1)}
    />
  );
}

function CheckView({
  api,
  id,
  retried,
  onTryAgain,
}: {
  api: string;
  id: string;
  /** Opened by "Try again": the button that had focus is gone with the view before. */
  retried: boolean;
  onTryAgain: () => void;
}) {
  const [state, setState] = useState<State>({ kind: "waiting" });
  // Whether the person is waiting on this page: it showed progress, or they pressed "Try again"
  // (whose button is gone, so focus must go somewhere). Only then does the end take focus.
  // Opening a finished check's link is an ordinary page load, and focus is left alone.
  const [watched, setWatched] = useState(retried);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (retried) heading.current?.focus();
  }, [retried]);

  useEffect(() => {
    // Aborts the report fetches too when the page is left.
    const leaving = new AbortController();
    const stop = pollCheck({
      load: (signal) => getCheck(api, id, fetch, signal),
      onUpdate: (update) => {
        if (update.kind !== "check") {
          setState(update);
          return;
        }
        const check = update.check;
        if (check.status !== "done") {
          setWatched(true);
          setState({ kind: "progress", check });
          return;
        }
        setState({ kind: "fetching", check });
        // Each finished page's report, with a deadline (lib/check.ts): a stalled one becomes a row
        // saying it couldn't be fetched rather than leaving the page fetching for ever.
        void fetchCheckPages(api, check, leaving.signal).then((pages) => {
          if (leaving.signal.aborted) return;
          setState({ kind: "done", check, pages });
        });
      },
    });
    return () => {
      stop();
      leaving.abort();
    };
  }, [api, id]);

  const ended = state.kind !== "waiting" && state.kind !== "progress" && state.kind !== "fetching";
  useEffect(() => {
    if (ended && watched) heading.current?.focus();
  }, [ended, watched]);

  // Focus moved to the heading says how it ended, so the live region empties rather than saying
  // the same again.
  const live = ended && watched ? "" : liveText(state);
  useDocumentTitle(state.kind === "done" ? `Pages checked on ${frameLabel(state.check.url)}` : headingText(state));
  const done = state.kind === "done";
  const running = state.kind === "waiting" || state.kind === "progress" || state.kind === "fetching";
  // As on a scan's page (ScanPage.tsx), nothing on screen moves from one state to the next: the
  // band keeps its place, the list of pages is its last part so a page added moves nothing above
  // it (beside the rest on a wide window, globals.css), and once the overview shows, the band is visually hidden, holding only the live region.
  return (
    <div className="scan-page">
      {done && <Overview check={state.check} pages={state.pages} headingRef={heading} />}
      <div className={done ? "visually-hidden" : "band band-deep scan-band"}>
        <div className="container">
          {!done && (
            // Its key: as on a scan's page (ScanPage.tsx), how a check ended is a new heading.
            <h1 key={ended ? "heading-ended" : "heading-running"} ref={heading} tabIndex={-1}>
              {headingText(state)}
            </h1>
          )}
          <p aria-live="polite" aria-atomic="true" className={running ? "scan-live" : "visually-hidden"}>
            {live}
          </p>
          <div key={running ? "running" : "ended"}>
            <Body state={state} id={id} onTryAgain={onTryAgain} />
          </div>
        </div>
      </div>
    </div>
  );
}

function headingText(state: State): string {
  switch (state.kind) {
    case "waiting":
    case "progress":
    case "fetching":
    case "done":
      return CHECK_HEADINGS.running;
    default:
      return CHECK_HEADINGS[state.kind];
  }
}

function liveText(state: State): string {
  switch (state.kind) {
    case "waiting":
    case "fetching":
    case "done":
      return CHECK_LIVE[state.kind];
    case "progress":
      return checkProgressText(state.check);
    default:
      return checkEndedText(state.kind);
  }
}

/** A sentence from words.ts with its link: the words before, the link, and after. */
function LinkedSentence({
  words,
  href,
}: {
  words: { readonly before: string; readonly link: string; readonly after: string };
  href: string;
}) {
  return (
    <>
      {words.before} <SiteLink href={href}>{words.link}</SiteLink>
      {words.after}
    </>
  );
}

function Body({ state, id, onTryAgain }: { state: State; id: string; onTryAgain: () => void }) {
  switch (state.kind) {
    case "waiting":
    case "done":
      return null;
    case "progress":
    case "fetching":
      return (
        <>
          <p className="scan-url">
            Starting from: <span className="url">{shownAddress(state.check.url)}</span>
          </p>
          <div className="scan-columns scan-columns-list-last">
            <div>
              <ScanCount
                count={state.check.audits.filter(isFinished).length}
                of={state.check.audits.length}
                what={pluralWord(state.check.audits.length, "page finished", "pages finished")}
              />
              <p className="scan-note">{checkRunningNote(state.check.pages - 1)}</p>
              <p>
                <LinkedSentence words={CHECK_SENTENCES.keepOpen} href={checkHref(id)} />
              </p>
            </div>
            <PageList pages={state.check.audits} />
          </div>
        </>
      );
    case "not-found":
      return (
        <Unavailable>
          <LinkedSentence words={CHECK_SENTENCES.notFound} href="/" />
        </Unavailable>
      );
    case "unreachable":
      return (
        <Unavailable action={<Button onClick={onTryAgain}>Try again</Button>}>
          <LinkedSentence words={CHECK_SENTENCES.unreachable} href={EXAMPLE_PATH} />
        </Unavailable>
      );
    case "gave-up":
      return <Unavailable action={<Button onClick={onTryAgain}>Check again</Button>}>{CHECK_GAVE_UP}</Unavailable>;
    case "unexpected":
      return (
        <Unavailable action={<Button onClick={onTryAgain}>Try again</Button>}>
          {checkUnexpectedText(state.status)}
        </Unavailable>
      );
  }
}

/** Whether a page's scan is over, with a report or without. */
function isFinished(page: CheckAudit): boolean {
  return page.status === "done" || page.status === "failed";
}

/**
 * The pages so far, each with a shape for where it has got to (a tick, a turning ring, an empty
 * ring). Its words ("Done", "Queued") are for screen readers only: on screen they crowded the
 * addresses (December 2026). A page that couldn't be scanned says so on screen, with why.
 */
function PageList({ pages }: { pages: readonly CheckAudit[] }) {
  return (
    <ol className="scan-steps check-pages" aria-label="Pages">
      {pages.map((page) => {
        const look =
          page.status === "done"
            ? "done"
            : page.status === "failed"
              ? "failed"
              : page.status === "running"
                ? "now"
                : "waiting";
        return (
          <li key={page.id} className={`scan-step check-page scan-step-${look}`}>
            <span className="scan-step-marker" aria-hidden="true" />
            <span className="check-page-text">
              <span className="url">{shownAddress(page.url)}</span>{" "}
              <span className={page.status === "failed" ? "check-page-state" : "check-page-state visually-hidden"}>
                ({checkPageState(page)})
              </span>
              {page.status === "failed" && (
                <>
                  {" "}
                  <span className="check-page-why">{SCAN_FAILURES[failureCode(page)]}</span>
                </>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The finished check: what was counted, where the pages came from, each page, and what to fix first. */
function Overview({
  check,
  pages,
  headingRef,
}: {
  check: Check;
  pages: CheckPageResult[];
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  const totals = checkTotals(pages);
  const fixes = mergeFixes(pages);
  const source = pagesSourceText(check);
  const stopped = stoppedByText(check.stoppedBy);
  return (
    <article className="check-overview" aria-labelledby="check-heading">
      <header className="hero">
        <div className="container">
          <h1 id="check-heading" ref={headingRef} tabIndex={-1} className="hero-heading">
            {checkHeadline(frameLabel(check.url), totals, fixes)}
          </h1>
          <div className="check-lead">
            <div>
              <p>
                {plural(pages.length, "page", "pages")}, starting from{" "}
                <strong className="url">{shownAddress(check.url)}</strong>.{" "}
                {checkCountedText(totals.pages, pages.length)}
              </p>
              {totals.pages > 0 && <p className="check-sentence">{overviewSentence(totals)}</p>}
              {stopped !== null && <p>{stopped}</p>}
            </div>
            {/* What every report says it is not (HANDOFF §10): the pages' reports each carry it, and so does their overview. */}
            <p className="check-notice">{SCAN_NOTICE}</p>
          </div>
        </div>
      </header>
      <section className="band band-soft" aria-labelledby="check-pages-heading">
        <div className="container">
          <h2 id="check-pages-heading">Each page</h2>
          {source !== null && <p className="band-lead">{source}</p>}
          <PageTable pages={pages} totals={totals} />
        </div>
      </section>
      <section className="band" aria-labelledby="check-fixes-heading">
        <div className="container">
          <h2 id="check-fixes-heading">What to fix first, across the pages</h2>
          <SiteFixes fixes={fixes} pagesRead={totals.pages} />
        </div>
      </section>
      <section className="band band-deep band-call" aria-labelledby="check-again-heading">
        <div className="container">
          <div>
            <h2 id="check-again-heading">Made the changes? Scan again</h2>
            <p className="band-lead">
              Then work through the criteria only a person can check. Each page&rsquo;s report lists them.
            </p>
          </div>
          <ButtonLink size="large" className="wide-on-phone" href="/#scan-url">
            Scan a page
          </ButtonLink>
        </div>
      </section>
    </article>
  );
}

type Totals = ReturnType<typeof checkTotals>;

/** The three counts of a page or of all of them, in the order the columns have them. */
const COLUMNS = [
  { key: "failed", label: STATE_LABELS.failed, look: "problem-failed" },
  { key: "needsHuman", label: STATE_LABELS["needs-human"], look: "problem-check" },
  { key: "notTested", label: TAB_LABELS["not-tested"], look: "problem-skipped" },
] as const;

/**
 * Each page with its counts and its report: a table on a wide window, and on a phone, where its
 * columns don't fit, a block for each page. Only one shows (globals.css).
 */
function PageTable({ pages, totals }: { pages: CheckPageResult[]; totals: Totals }) {
  // A total only of what was counted: none when no page's report could be read.
  const total = pages.length > 1 && totals.pages > 0;
  const totalLabel = `All ${plural(totals.pages, "page", "pages")} counted`;
  return (
    <>
      <table className="problem-grid check-table wide-only">
        <caption>Each page checked, with its counts and a link to its own report</caption>
        <thead>
          <tr>
            <th scope="col">Page</th>
            {COLUMNS.map(({ key, label }) => (
              <th key={key} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pages.map((page) => (
            <tr key={page.id}>
              <th scope="row">
                <PageName page={page} />
              </th>
              {page.kind === "report" ? (
                COLUMNS.map(({ key, look }) => (
                  <td key={key}>
                    <CountCell count={page.counts[key]} look={look} />
                  </td>
                ))
              ) : (
                <td colSpan={COLUMNS.length}>
                  <NoCounts page={page} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot>
            <tr>
              <th scope="row">{totalLabel}</th>
              {COLUMNS.map(({ key }) => (
                <td key={key} className="check-total">
                  {totals[key]}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      <ul className="check-blocks narrow-only">
        {pages.map((page) => (
          <li key={page.id}>
            <PageName page={page} />
            {page.kind === "report" ? (
              <dl className="problem-levels">
                {COLUMNS.map(({ key, label, look }) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      <CountCell count={page.counts[key]} look={look} />
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <NoCounts page={page} />
            )}
          </li>
        ))}
        {total && (
          <li>
            <p className="check-page-name">{totalLabel}</p>
            <dl className="problem-levels">
              {COLUMNS.map(({ key, label }) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd className="check-total">{totals[key]}</dd>
                </div>
              ))}
            </dl>
          </li>
        )}
      </ul>
    </>
  );
}

/** A page's address, and the link to its report, or to why it has none. */
function PageName({ page }: { page: CheckPageResult }) {
  return (
    <>
      <span className="check-page-name url">{shownAddress(page.url)}</span>
      <Pause />
      <SiteLink href={permalinkHref(page.id)} className="target-link">
        {page.kind === "report" ? "Open the report" : "See why"}
        <span className="visually-hidden"> for {shownAddress(page.url)}</span>
      </SiteLink>
    </>
  );
}

function CountCell({ count, look }: { count: number; look: string }) {
  if (count === 0) return <span className="problem-cell">0</span>;
  return (
    <span className="problem-cell problem-cell-found">
      <span className={`problem-part ${look}`}>{count}</span>
    </span>
  );
}

/** Why a page has no counts. */
function NoCounts({ page }: { page: Exclude<CheckPageResult, { kind: "report" }> }) {
  return (
    <p className="check-no-counts">
      {page.kind === "failed" ? (
        <>
          <span className="check-page-state">{CHECK_ROW_STATES.failed}</span> {SCAN_FAILURES[page.code]}
        </>
      ) : (
        <>
          <span className="check-page-state">{CHECK_ROW_STATES.unreadable}</span> {page.problem}
        </>
      )}
    </p>
  );
}

/** The fixes merged across the pages, in the engine's order, each linking to the pages it is on. */
function SiteFixes({ fixes, pagesRead }: { fixes: SiteFix[]; pagesRead: number }) {
  const lead = checkFixesLead(fixes.length, pagesRead);
  if (fixes.length === 0) return <p>{lead}</p>;
  return (
    <>
      <p className="band-lead">{lead}</p>
      <ol className="ruled fix-rows check-fixes">
        {fixes.map((fix) => (
          <li key={fix.key} className="split" data-fix-key={fix.key}>
            <p className="fix-row-count">
              <span className="count-value">{fix.failures}</span>
              {` ${pluralWord(fix.failures, "failure", "failures")} ${fix.clears ? "it clears" : "it holds"}`}
            </p>
            <div>
              <h3 className="fix-row-title">
                {fix.headline}
                <Pause /> <LevelTag level={fix.level ?? "not given"} />
              </h3>
              <p>
                {checkFixMeta({
                  onPages: fix.pages.length,
                  pagesRead,
                  clears: fix.clears,
                  failures: fix.failures,
                  criteria: fix.criteria,
                })}
              </p>
              <FixSamples group={fix.group} />
              <ul className="check-fix-pages" aria-label={`Pages with this fix: ${fix.headline}`}>
                {fix.pages.map((page) => (
                  <li key={page.id}>
                    <SiteLink href={permalinkHref(page.id, "fix-first")} className="check-fix-page">
                      <span className="url">{shownAddress(page.url)}</span>{" "}
                      <span className="check-fix-count">({plural(page.failures, "failure", "failures")})</span>
                    </SiteLink>
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
