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
import { frameLabel, overviewSentence } from "@/lib/overview";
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
  checkCountedText,
  checkEndedText,
  checkFixMeta,
  checkFixesLead,
  checkOverviewTitle,
  checkPageState,
  checkProgressText,
  checkRunningNote,
  checkUnexpectedText,
  pagesSourceText,
  plural,
  stoppedByText,
} from "@/lib/words";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { PageHeader } from "./ui/PageHeader";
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
      <div className="page page-narrow">
        <Card as="div" className="scan-card scan-card-unavailable" data-lift>
          <h1>{CHECK_HEADINGS.running}</h1>
          <Unavailable>
            <LinkedSentence words={CHECK_SENTENCES.unavailable} href={EXAMPLE_PATH} />
          </Unavailable>
        </Card>
      </div>
    );
  }
  // The query is only known in the browser (useSearchParams needs this boundary in a static export).
  return (
    <Suspense
      fallback={
        <div className="scan-page">
          <div className="page page-narrow">
            <Card as="div" className="scan-card" data-lift>
              <h1>{CHECK_HEADINGS.running}</h1>
            </Card>
          </div>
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
      <div className="page page-narrow">
        <Card as="div" className="scan-card scan-card-unavailable" data-lift>
          <h1>{CHECK_HEADINGS["no-id"]}</h1>
          <Unavailable>
            <LinkedSentence words={CHECK_SENTENCES.noId} href="/" />
          </Unavailable>
        </Card>
      </div>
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
  const done = state.kind === "done";
  const running = state.kind === "waiting" || state.kind === "progress" || state.kind === "fetching";
  // As on a scan's page (ScanPage.tsx), nothing on screen moves from one state to the next: the
  // card keeps its place, the list of pages is its last part so a page added moves nothing above
  // it, and once the overview shows, the card is visually hidden, holding only the live region.
  return (
    <div className="scan-page">
      {done && <Overview check={state.check} pages={state.pages} headingRef={heading} />}
      <div className={done ? "visually-hidden" : "page page-narrow"}>
        <Card as="div" className={done ? "scan-card visually-hidden" : `scan-card scan-card-${state.kind}`} data-lift>
          {!done && (
            <h1 ref={heading} tabIndex={-1}>
              {headingText(state)}
            </h1>
          )}
          <p aria-live="polite" aria-atomic="true" className={running ? "scan-live" : "visually-hidden"}>
            {live}
          </p>
          <div key={running ? "running" : "ended"}>
            <Body state={state} id={id} onTryAgain={onTryAgain} />
          </div>
        </Card>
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
            Starting from: <span className="url">{state.check.url}</span>
          </p>
          <p className="scan-note">{checkRunningNote(state.check.pages - 1)}</p>
          <p>
            <LinkedSentence words={CHECK_SENTENCES.keepOpen} href={checkHref(id)} />
          </p>
          <PageList pages={state.check.audits} />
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

/** The pages so far, each with where it has got to in words, and a shape for it as well. */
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
              <span className="url">{page.url}</span> <span className="check-page-state">({checkPageState(page)})</span>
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
    <article className="check-overview page" aria-labelledby="check-heading">
      <PageHeader
        level={1}
        headingId="check-heading"
        headingRef={headingRef}
        title={checkOverviewTitle(frameLabel(check.url))}
        meta={
          <p>
            {plural(pages.length, "page", "pages")}, starting from <span className="url">{check.url}</span>
          </p>
        }
      />
      <section aria-labelledby="check-totals-heading">
        <h2 id="check-totals-heading">Across the pages</h2>
        <p>{checkCountedText(totals.pages, pages.length)}</p>
        {totals.pages > 0 && <p className="check-sentence">{overviewSentence(totals)}</p>}
        {source !== null && <p>{source}</p>}
        {stopped !== null && <p>{stopped}</p>}
        {/* What every report says it is not (HANDOFF §10): the pages' reports each carry it, and so does their overview. */}
        <p className="check-notice">{SCAN_NOTICE}</p>
      </section>
      <section aria-labelledby="check-pages-heading">
        <h2 id="check-pages-heading">Each page</h2>
        <PageTable pages={pages} totals={totals} />
      </section>
      <section aria-labelledby="check-fixes-heading">
        <h2 id="check-fixes-heading">What to fix first, across the pages</h2>
        <SiteFixes fixes={fixes} pagesRead={totals.pages} />
      </section>
    </article>
  );
}

function PageTable({ pages, totals }: { pages: CheckPageResult[]; totals: ReturnType<typeof checkTotals> }) {
  return (
    <div className="table-scroll check-table-scroll" role="region" aria-labelledby="check-pages-caption" tabIndex={0}>
      <table className="check-table">
        <caption id="check-pages-caption">Each page checked, with its counts and a link to its own report</caption>
        <thead>
          <tr>
            <th scope="col">Page</th>
            <th scope="col" className="col-count">
              Failed
            </th>
            <th scope="col" className="col-count">
              Needs a human
            </th>
            <th scope="col" className="col-count">
              Not tested
            </th>
            <th scope="col" className="col-report">
              Report
            </th>
          </tr>
        </thead>
        <tbody>
          {pages.map((page) => (
            <tr key={page.id}>
              <th scope="row">
                <span className="url">{page.url}</span>
              </th>
              {page.kind === "report" ? (
                <>
                  <td className="col-count">{page.counts.failed}</td>
                  <td className="col-count">{page.counts.needsHuman}</td>
                  <td className="col-count">{page.counts.notTested}</td>
                </>
              ) : (
                <td colSpan={3}>
                  {page.kind === "failed" ? (
                    <>
                      <span className="check-page-state">{CHECK_ROW_STATES.failed}</span> {SCAN_FAILURES[page.code]}
                    </>
                  ) : (
                    <>
                      <span className="check-page-state">{CHECK_ROW_STATES.unreadable}</span> {page.problem}
                    </>
                  )}
                </td>
              )}
              <td className="col-report">
                <SiteLink href={permalinkHref(page.id)} className="target-link">
                  {page.kind === "report" ? "Open the report" : "See why"}
                  <span className="visually-hidden"> for {page.url}</span>
                </SiteLink>
              </td>
            </tr>
          ))}
        </tbody>
        {/* A total only of what was counted: none when no page's report could be read. */}
        {pages.length > 1 && totals.pages > 0 && (
          <tfoot>
            <tr>
              <th scope="row">All {plural(totals.pages, "page", "pages")} counted</th>
              <td className="col-count">{totals.failed}</td>
              <td className="col-count">{totals.needsHuman}</td>
              <td className="col-count">{totals.notTested}</td>
              <td />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** The fixes merged across the pages, in the engine's order, each linking to the pages it is on. */
function SiteFixes({ fixes, pagesRead }: { fixes: SiteFix[]; pagesRead: number }) {
  const lead = checkFixesLead(fixes.length, pagesRead);
  if (fixes.length === 0) return <p>{lead}</p>;
  return (
    <>
      <p className="section-lead">{lead}</p>
      <ol className="fix-groups check-fixes">
        {fixes.map((fix) => (
          <Card as="li" key={fix.key} className="check-fix" data-fix-key={fix.key}>
            <h3>
              <span className="fix-headline">{fix.headline}</span> <LevelTag level={fix.level ?? "not given"} />
            </h3>
            <p className="fix-meta">
              {checkFixMeta({
                onPages: fix.pages.length,
                pagesRead,
                clears: fix.clears,
                failures: fix.failures,
                criteria: fix.criteria,
              })}
            </p>
            <ul className="check-fix-pages" aria-label={`Pages with this fix: ${fix.headline}`}>
              {fix.pages.map((page) => (
                <li key={page.id}>
                  <SiteLink href={permalinkHref(page.id, "fix-first")} className="target-link">
                    <span className="url">{page.url}</span>
                  </SiteLink>{" "}
                  <span className="check-fix-count">({plural(page.failures, "failure", "failures")})</span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </ol>
    </>
  );
}
