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
import { checkPage, checkTotals, mergeFixes, type CheckPage as CheckPageResult, type SiteFix } from "@/lib/check";
import { EXAMPLE_PATH, checkHref, permalinkHref } from "@/lib/links";
import { frameLabel, overviewSentence } from "@/lib/overview";
import { failureCode, getAudit, getCheck, type Check, type CheckAudit } from "@/lib/scan-api";
import { pollCheck } from "@/lib/scan-poll";
import {
  SCAN_FAILURES,
  SCAN_UNREACHABLE,
  checkCountedText,
  checkFixPagesText,
  checkPageState,
  checkProgressText,
  criterionLabel,
  foundInText,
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

const CHECKING = "Checking pages";

export function CheckPage({ api }: { api: string | null }) {
  if (api === null) {
    return (
      <div className="page page-narrow">
        <Card as="div" className="scan-card scan-card-unavailable" data-lift>
          <h1>{CHECKING}</h1>
          <Unavailable>
            The hosted scan isn&rsquo;t available on this site yet, so there is no check to show.{" "}
            <SiteLink href={EXAMPLE_PATH}>See an example report</SiteLink>.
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
              <h1>{CHECKING}</h1>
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
          <h1>No check named</h1>
          <Unavailable>
            This address doesn&rsquo;t say which check to show: it should end in <code>?id=</code> and the check&rsquo;s
            id. <SiteLink href="/">Start a scan on the home page</SiteLink>.
          </Unavailable>
        </Card>
      </div>
    );
  }
  return <CheckView key={`${id}/${attempt}`} api={api} id={id} onTryAgain={() => setAttempt((n) => n + 1)} />;
}

function CheckView({ api, id, onTryAgain }: { api: string; id: string; onTryAgain: () => void }) {
  const [state, setState] = useState<State>({ kind: "waiting" });
  // Whether this page showed progress: only then does the end take focus, as the person is
  // waiting on this page. Opening a finished check's link is an ordinary page load.
  const [watched, setWatched] = useState(false);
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
        // A page that failed has no report to fetch: the check already says why.
        void Promise.all(
          check.audits.map((entry) =>
            entry.status === "done" ? getAudit(api, entry.id, fetch, leaving.signal) : Promise.resolve(null),
          ),
        ).then((answers) => {
          if (leaving.signal.aborted) return;
          const pages = check.audits.map((entry, index) => checkPage(entry, answers[index] ?? null));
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
      return CHECKING;
    case "not-found":
      return "No check with this id";
    case "unreachable":
      return "The scanner can’t be reached";
    case "gave-up":
      return "The check is taking longer than it should";
    case "unexpected":
      return "The scanner’s answer couldn’t be read";
  }
}

function liveText(state: State): string {
  switch (state.kind) {
    case "waiting":
      return "Asking the scanner how the check is going.";
    case "progress":
      return checkProgressText(state.check);
    case "fetching":
      return "Every page is finished. Fetching their reports.";
    case "done":
      return "The check is done. The overview is below.";
    default:
      return headingText(state) + ".";
  }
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
          <p className="scan-note">
            A check of several pages takes a few minutes: the address you gave is scanned first, then WCAG Checker finds
            up to {state.check.pages - 1} more pages of the site and scans them, and lists them here.
          </p>
          <p>
            Keep this page open: the overview opens here when the check is done. To come back to it later, keep{" "}
            <SiteLink href={checkHref(id)}>the link to this check</SiteLink>.
          </p>
          <PageList pages={state.check.audits} />
        </>
      );
    case "not-found":
      return (
        <Unavailable>
          The scanner has no check with this id. The link may be mistyped or cut short, or the check may be more than 30
          days old: the scanner keeps each scan for 30 days. <SiteLink href="/">Start a new scan</SiteLink>.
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
          The check hasn&rsquo;t finished after twenty minutes, so this page has stopped asking. The scanner stops any
          page that runs much longer than two minutes, so something has gone wrong.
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
  const stopped = stoppedByText(check.stoppedBy);
  return (
    <article className="check-overview page" aria-labelledby="check-heading">
      <PageHeader
        level={1}
        headingId="check-heading"
        headingRef={headingRef}
        kicker="Check of several pages"
        title={`Pages checked on ${frameLabel(check.url)}`}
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
        <p>{foundInText(check.foundIn)}</p>
        {stopped !== null && <p>{stopped}</p>}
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
                      <span className="check-page-state">Couldn&rsquo;t be scanned.</span> {SCAN_FAILURES[page.code]}
                    </>
                  ) : (
                    <>
                      <span className="check-page-state">Can&rsquo;t be shown.</span> {page.problem}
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
        {pages.length > 1 && (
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
  if (fixes.length === 0) {
    return (
      <p>
        Nothing failed on the pages that could be scanned, so there is nothing to fix first. Each page&rsquo;s report
        still lists what needs a person to look at.
      </p>
    );
  }
  return (
    <>
      <p className="section-lead">
        {plural(fixes.length, "fix", "fixes")}, level A first, then the most failures each clears. Each page&rsquo;s
        report shows the fix in full, with its colours and the elements it touches.
      </p>
      <ol className="fix-groups check-fixes">
        {fixes.map((fix) => (
          <Card as="li" key={fix.key} className="check-fix" data-fix-key={fix.key}>
            <h3>
              <span className="fix-headline">{fix.headline}</span> <LevelTag level={fix.level ?? "not given"} />
            </h3>
            <p className="fix-meta">
              {checkFixPagesText(fix.pages.length, pagesRead)} · {fix.clears ? "clears" : "holds"}{" "}
              {plural(fix.failures, "failure", "failures")} · WCAG {fix.criteria.map(criterionLabel).join(" and ")}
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
