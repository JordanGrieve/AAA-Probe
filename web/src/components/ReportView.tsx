"use client";

// One page's report: a header (the page, when and how it was scanned, Copy link, Print), the
// report's own navigation (ReportNav: a sidebar, or links above the report on narrow windows),
// then the overview (the charts, how the page was scanned, what to fix first), the findings, the
// coverage table, and the finding detail when the address names one (#finding-<key>). No verdict
// words (HANDOFF §10; tests/wording.ts lists them).
//
// While a finding is open, the rest of the report is hidden on screen only (screen-hidden), so
// printing always gives the whole report and never the detail on its own.
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { groupClears, groupViews, type GroupView } from "@/lib/derive";
import { findByAnchor } from "@/lib/findings";
import { printMarginCss } from "@/lib/print";
import type { Report } from "@/lib/report";
import type { ViewState } from "@/lib/url-state";
import type { ViewPage } from "@/lib/view-page";
import { criterionLabel, formatScanDate, limitationText, plural } from "@/lib/words";
import { CopyButton, CopyLinkButton } from "./CopyButton";
import { Coverage } from "./Coverage";
import { Dashboard } from "./Dashboard";
import { DecisionControl } from "./DecisionControl";
import { DecisionCounts, DecisionsPanel } from "./DecisionsPanel";
import { FindingDetail } from "./FindingDetail";
import { Findings, rowLinkId } from "./Findings";
import { ReportNav } from "./ReportNav";
import { Swatch } from "./Swatch";
import { Card, PageHeader } from "./Ui";

interface Props {
  page: ViewPage;
  headingRef: RefObject<HTMLHeadingElement | null>;
  view: ViewState;
  onViewChange: (next: ViewState) => void;
  /** The address's fragment without the #, or null. */
  fragment: string | null;
  /** More buttons for the header, after Copy link and Print (a hosted scan's Scan again). */
  actions?: ReactNode;
}

export function ReportView({ page, headingRef, view, onViewChange, fragment, actions }: Props) {
  if (page.unscanned !== null) {
    return (
      <article className="report report-simple" aria-labelledby="report-heading">
        <PageHeader headingId="report-heading" headingRef={headingRef} kicker="Not scanned: " title={page.unscanned.url} />
        <Card className="card-problem">
          <p>
            The GitHub Action couldn&rsquo;t scan this page (exit code {page.unscanned.exitCode}), so there is no report
            for it. What Probe said:
          </p>
          <pre className="code-block">{page.unscanned.error}</pre>
        </Card>
      </article>
    );
  }
  if (page.report === null) {
    return (
      <article className="report report-simple" aria-labelledby="report-heading">
        <PageHeader headingId="report-heading" headingRef={headingRef} title="This file couldn’t be opened" />
        <p className="problem">{page.problem}</p>
      </article>
    );
  }
  return (
    <LoadedReport
      report={page.report}
      page={page}
      headingRef={headingRef}
      view={view}
      onViewChange={onViewChange}
      fragment={fragment}
      actions={actions}
    />
  );
}

function LoadedReport({ report, page, headingRef, view, onViewChange, fragment, actions }: Props & { report: Report }) {
  const open = fragment === null ? null : findByAnchor(report, fragment);
  const openAnchor = open?.anchor ?? null;
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const lastOpen = useRef<string | null>(null);
  // The fragment when the detail closes: a link to a part of the report (the navigation) wins
  // over going back to the finding's row.
  const fragmentNow = useRef(fragment);
  useEffect(() => {
    fragmentNow.current = fragment;
  }, [fragment]);

  // Opening a finding moves focus to its heading; closing it returns focus to its row's link,
  // or to the part of the report the address now names.
  useEffect(() => {
    if (openAnchor !== null) {
      lastOpen.current = openAnchor;
      detailHeading.current?.focus();
      return;
    }
    const previous = lastOpen.current;
    lastOpen.current = null;
    if (previous === null) return;
    const named = fragmentNow.current === null ? null : document.getElementById(fragmentNow.current);
    if (named !== null) {
      // It was hidden with the rest of the report when the browser tried to scroll to it.
      named.scrollIntoView();
      if (named.tabIndex >= 0 || named.hasAttribute("tabindex")) named.focus();
      return;
    }
    const link = document.getElementById(rowLinkId(previous));
    if (link !== null && link.offsetParent !== null) {
      link.focus();
    } else {
      document.getElementById("findings-heading")?.focus();
    }
  }, [openAnchor]);

  // Closed <details> don't print their contents: open them for printing, then put them back.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      // Not the decision forms: they are screen-only controls, and opening one resets it.
      opened = Array.from(document.querySelectorAll<HTMLDetailsElement>(".report details:not([open]):not(.decision-form)"));
      opened.forEach((d) => (d.open = true));
    };
    const after = () => {
      opened.forEach((d) => (d.open = false));
      opened = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);

  const title = report.target.title.trim() === "" ? report.target.finalUrl : report.target.title;
  const c = report.conditions;
  // A link to this view opens the same report only for the bundled examples and hosted scans;
  // a report opened from a file lives in this tab alone.
  const shareable = page.key.startsWith("example/") || page.key.startsWith("scan/");
  return (
    <article className="report" aria-labelledby="report-heading">
      {/* The printed sheets' running header and footer (lib/print.ts escapes the report's text). */}
      <style>{printMarginCss(report.target.finalUrl, report.target.scannedAt)}</style>
      <div className="report-head">
        <PageHeader
          headingId="report-heading"
          headingRef={headingRef}
          kicker={
            <>
              Report<span className="kicker-colon">:</span>{" "}
            </>
          }
          title={title}
          meta={
            <>
              <p className="report-meta">
                <span className="url">{report.target.finalUrl}</span>
                <span className="meta-sep" aria-hidden="true">
                  ·
                </span>
                <time dateTime={report.target.scannedAt}>{formatScanDate(report.target.scannedAt)}</time>
                <span className="meta-sep" aria-hidden="true">
                  ·
                </span>
                <span>{c.browser}</span>
                <span className="meta-sep" aria-hidden="true">
                  ·
                </span>
                <span>
                  {c.viewportWidth}×{c.viewportHeight}
                  <span className="visually-hidden"> CSS pixels</span>
                </span>
                <span className="meta-sep" aria-hidden="true">
                  ·
                </span>
                <span>{c.colorScheme === "dark" ? "dark" : "light"} scheme</span>
                <span className="meta-sep" aria-hidden="true">
                  ·
                </span>
                <span>Probe {report.tool.version}</span>
              </p>
              {report.target.requestedUrl !== report.target.finalUrl && (
                <p className="report-meta">
                  Asked for <span className="url">{report.target.requestedUrl}</span> (the browser was redirected)
                </p>
              )}
            </>
          }
          actions={
            <div className="screen-only button-row">
              {shareable && <CopyLinkButton />}
              <button type="button" className="button" onClick={() => window.print()}>
                Print or save as PDF
              </button>
              {actions}
            </div>
          }
        />
        <p className="notice">{report.notice}</p>
      </div>

      <ReportNav report={report} view={view} onViewChange={onViewChange} />

      <div className="report-main">
        {open !== null && (
          <FindingDetail
            entry={open}
            report={report}
            imageUrl={page.imageUrl}
            headingRef={detailHeading}
            actions={
              // Exempt text isn't failed or for a human, so there is nothing to decide.
              open.state === "exempt" ? undefined : (
                // Keyed by the finding, so moving to another finding starts a fresh form.
                <DecisionControl key={open.key} page={report.target.requestedUrl} finding={open.item.finding} state={open.state} />
              )
            }
          />
        )}

        <div className={open !== null ? "screen-hidden" : undefined} data-testid="report-body">
          <Dashboard report={report} />
          <Conditions report={report} />
          <DecisionCounts report={report} />
          <FixFirst report={report} />
          <DecisionsPanel report={report} />
          <Findings report={report} page={page} view={view} onViewChange={onViewChange} />
          <Coverage coverage={report.coverage} filters={view.coverage} onChange={(coverage) => onViewChange({ ...view, coverage })} />
        </div>
      </div>
    </article>
  );
}

function Conditions({ report }: { report: Report }) {
  const c = report.conditions;
  const notInside = [
    ...report.limitations.map((l) => limitationText(l.kind, l.count)),
    ...(report.axe !== null && report.axe.framesNotChecked > 0
      ? [`${plural(report.axe.framesNotChecked, "frame", "frames")} axe-core couldn't reach, so their content wasn't checked against its rules.`]
      : []),
  ];
  return (
    <Card labelledBy="conditions-heading" className="conditions">
      <h3 id="conditions-heading">How the page was scanned</h3>
      <dl className="facts">
        <div>
          <dt>Browser</dt>
          <dd>{c.browser}</dd>
        </div>
        <div>
          <dt>Window size</dt>
          <dd>
            {c.viewportWidth} by {c.viewportHeight} CSS pixels
          </dd>
        </div>
        <div>
          <dt>Colour scheme</dt>
          <dd>
            {c.colorScheme === "dark" ? "Dark" : "Light"} was asked for,{" "}
            {c.colorSchemeTookEffect ? "and the page saw it." : "but the page didn't respond to it."}
          </dd>
        </div>
        <div>
          <dt>Waited for</dt>
          <dd>{c.waitedFor}</dd>
        </div>
        <div>
          <dt>Settling</dt>
          <dd>
            <SettledText settled={c.settled} />
          </dd>
        </div>
        <div>
          <dt>Not looked inside</dt>
          <dd>
            {notInside.length === 0 ? (
              "No frames or shadow roots were found."
            ) : (
              <ul>
                {notInside.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        <div>
          <dt>Other rules</dt>
          <dd>
            {report.axe === null
              ? "axe-core didn't run, so only text contrast was checked."
              : `axe-core ${report.axe.version}, ${plural(report.axe.rulesRun, "rule", "rules")} run.`}
          </dd>
        </div>
        <div>
          <dt>Screenshot</dt>
          <dd>
            {report.evidence === null
              ? "None taken."
              : `${report.evidence.file}, ${report.evidence.width} by ${report.evidence.height} pixels` +
                (report.evidence.clipped ? ". The page was taller, so only its top part was captured." : ".")}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

function SettledText({ settled }: { settled: Report["conditions"]["settled"] }) {
  if (settled === null) {
    return <>Measured straight after loading, without scrolling or waiting for animations.</>;
  }
  const lines = [
    settled.scrollSteps === 0
      ? "The page fitted in the window, so there was nothing to scroll."
      : `Scrolled ${plural(settled.scrollSteps, "screen", "screens")} down and back to the top` +
        (settled.reachedBottom ? ", reaching the bottom." : ", but stopped before the bottom: reveals further down may not have run."),
  ];
  if (settled.animationsStillRunning > 0) {
    lines.push(
      `${plural(settled.animationsStillRunning, "animation was", "animations were")} still running when measured: text they move or fade may have been measured part-way.`,
    );
  }
  if (settled.endlessAnimationsPaused > 0) {
    lines.push(`${plural(settled.endlessAnimationsPaused, "endless animation was", "endless animations were")} paused where it was.`);
  }
  return <>{lines.join(" ")}</>;
}

function FixFirst({ report }: { report: Report }) {
  let groups: GroupView[];
  try {
    groups = groupViews(report);
  } catch (error) {
    return (
      <section className="report-section" aria-labelledby="fix-first-heading">
        <h3 id="fix-first-heading" tabIndex={-1}>
          What to fix first
        </h3>
        <p className="problem">These fixes can&rsquo;t be shown: {error instanceof Error ? error.message : String(error)}</p>
      </section>
    );
  }
  return (
    <section className="report-section" aria-labelledby="fix-first-heading">
      <h3 id="fix-first-heading" tabIndex={-1}>
        What to fix first
      </h3>
      {groups.length === 0 ? (
        <p>Nothing is in the failed lists, so there is nothing to fix first. Check Needs a human and Not tested below.</p>
      ) : (
        <>
          <p className="section-lead">
            Each card is one change that clears a group of failures. Probe lists them level A first, then AA, then AAA,
            and within a level the change that clears most first.
          </p>
          <ol className="fix-groups">
            {groups.map((group) => (
              <li key={group.id} className="fix-group card" data-group-id={group.id}>
                {group.kind === "contrast" ? <ContrastGroupItem group={group} /> : <AxeGroupItem group={group} />}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function GroupMeta({ group }: { group: GroupView }) {
  return (
    <p className="fix-meta">
      {groupClears(group) ? "Clears" : "Holds"} {plural(group.count, "failure", "failures")}: {group.affected}. Level{" "}
      {group.level ?? "not given"}. WCAG {group.criteria.map(criterionLabel).join(" and ")}.
    </p>
  );
}

function ContrastGroupItem({ group }: { group: Extract<GroupView, { kind: "contrast" }> }) {
  return (
    <>
      <h4>{group.headline}</h4>
      <GroupMeta group={group} />
      {/* One row per background: the text as it is now, then each fix on the same background. */}
      <div className="swatch-compare">
        {group.now.map((now, index) => (
          <div key={now.ground} className="swatch-pair">
            <span data-role="now">
              <Swatch {...now} />
            </span>
            {group.fixes.map((fix) => {
              const after = fix.swatches[index];
              return after === undefined ? null : (
                <span key={fix.level} className="swatch-after" data-role="fix" data-level={fix.level}>
                  <span className="swatch-arrow" aria-hidden="true">
                    →
                  </span>
                  <Swatch {...after} />
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {group.fixes.map((fix) => (
        <div key={fix.level} className="group-fix" data-level={fix.level}>
          <p>{fix.verified}</p>
          <p className="css-line">
            <code>{fix.css}</code> <CopyButton text={fix.css} label="Copy CSS" context={`${fix.level} colour for ${group.ink}`} />
          </p>
        </div>
      ))}
      {group.unavailable.map((gap) => (
        <p key={gap.levels} className="unavailable">
          No shared {gap.levels} colour. {gap.reason}
        </p>
      ))}
      <Members group={group} noun="piece of text" nouns="pieces of text" />
    </>
  );
}

function AxeGroupItem({ group }: { group: Extract<GroupView, { kind: "axe-rule" }> }) {
  return (
    <>
      <h4>{group.headline}</h4>
      <GroupMeta group={group} />
      <p>
        This is axe-core&rsquo;s description of the rule: guidance, not a fix Probe computed.
        {group.helpUrl !== null && (
          <>
            {" "}
            <a href={group.helpUrl}>axe-core&rsquo;s page about {group.rule} (on Deque&rsquo;s site)</a>
          </>
        )}
      </p>
      <Members group={group} noun="element" nouns="elements" />
    </>
  );
}

function Members({ group, noun, nouns }: { group: GroupView; noun: string; nouns: string }) {
  return (
    <details className="members">
      <summary>Which {group.members.length === 1 ? noun : nouns}: {plural(group.members.length, noun, nouns)}</summary>
      <ul>
        {group.members.map((m, i) => (
          <li key={`${m.selector}-${i}`}>
            {m.element} <code className="selector">{m.selector}</code>
          </li>
        ))}
      </ul>
    </details>
  );
}
