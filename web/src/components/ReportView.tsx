"use client";

// One page's report (design D2): the header band (ReportHeader: the page's title as the h1, its
// address, how it was scanned, the buttons, the notice and the screenshot), the tab bar
// (ReportTabs), then the tab's view: the overview, what to fix first, the three findings lists
// or the coverage table; or one finding's detail when the address names one (#finding-<key>),
// under its list's tab. No verdict words (HANDOFF §10; tests/wording.ts lists them).
//
// Every view is in the page all the time and the ones not chosen are hidden on screen only
// (screen-hidden), so printing always gives the whole report, every tab one after another, and
// never a detail on its own.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { NO_FILTERS, findByAnchor, tabCounts } from "@/lib/findings";
import { printMarginCss } from "@/lib/print";
import type { Report } from "@/lib/report";
import { TAB_HEADINGS, isFindingsTab, tabForFragment, type ReportTab, type ViewState } from "@/lib/url-state";
import { TAB_LABELS } from "@/lib/words";
import type { ViewPage } from "@/lib/view-page";
import { Coverage } from "./Coverage";
import { DecisionControl } from "./DecisionControl";
import { FindingDetail } from "./FindingDetail";
import { ReflowView } from "./ReflowView";
import { StructureView } from "./StructureView";
import { Findings, findingsStatus, rowLinkId } from "./Findings";
import { FixFirstView, fixGroupsOf } from "./FixFirst";
import { KeyboardView } from "./KeyboardView";
import { Overview } from "./Overview";
import { CompactReportHeader, ReportHeader } from "./ReportHeader";
import { ReportTabs } from "./ReportTabs";
import type { ViewChange } from "./useAddress";
import { Card } from "./ui/Card";
import { PageHeader } from "./ui/PageHeader";

/** How much of a newly chosen view must show above the bottom of the window, in CSS pixels. */
const MIN_VIEW_SHOWN = 160;

interface Props {
  page: ViewPage;
  headingRef: RefObject<HTMLHeadingElement | null>;
  view: ViewState;
  onViewChange: ViewChange;
  /** The address of a view of this report (useViewState's hrefFor). */
  hrefFor: (next: ViewState) => string;
  /** The address's fragment without the #, or null. */
  fragment: string | null;
  /** More buttons for the header, after Copy link and Print (a hosted scan's Scan again). */
  actions?: ReactNode;
  /** "compact": a bundled example under its introduction (ExampleIntro), the header in one line. */
  header?: "full" | "compact";
}

export function ReportView(props: Props) {
  const { page, headingRef } = props;
  if (page.unscanned !== null) {
    return (
      <article className="report report-simple page" aria-labelledby="report-heading">
        <PageHeader
          headingId="report-heading"
          headingRef={headingRef}
          level={1}
          kicker="Not scanned: "
          title={page.unscanned.url}
        />
        <Card className="card-problem">
          <p>
            WCAG Checker couldn&rsquo;t scan this page (exit code {page.unscanned.exitCode}), so there is no report for
            it. What WCAG Checker said:
          </p>
          <pre className="code-block">{page.unscanned.error}</pre>
        </Card>
      </article>
    );
  }
  if (page.report === null) {
    return (
      <article className="report report-simple page" aria-labelledby="report-heading">
        <PageHeader headingId="report-heading" headingRef={headingRef} level={1} title="This file couldn’t be opened" />
        <p className="problem">{page.problem}</p>
      </article>
    );
  }
  return <LoadedReport {...props} report={page.report} />;
}

function LoadedReport({
  report,
  page,
  headingRef,
  view,
  onViewChange,
  hrefFor,
  fragment,
  actions,
  header = "full",
}: Props & { report: Report }) {
  const open = fragment === null ? null : findByAnchor(report, fragment);
  const openAnchor = open?.anchor ?? null;
  // An open finding shows under its own list's tab; exempt text is listed under Failed.
  const findingTab: ReportTab | null = open === null ? null : open.state === "needs-human" ? "needs-human" : "failed";
  const tab: ReportTab = findingTab ?? view.tab;

  const detailHeading = useRef<HTMLHeadingElement>(null);
  const views = useRef<HTMLDivElement>(null);
  const lastOpen = useRef<string | null>(null);
  // A heading to focus once its tab shows (a link from before the tabs, such as #coverage-heading).
  const pendingFocus = useRef<string | null>(null);
  const [announced, setAnnounced] = useState("");
  // The fragment when the detail closes: a link to a part of the report wins over the finding's row.
  const fragmentNow = useRef(fragment);
  useEffect(() => {
    fragmentNow.current = fragment;
  }, [fragment]);

  // A fragment from the old report navigation (#coverage-heading, #fix-first-heading and the
  // rest) chooses its tab, in the address too, then its heading takes focus.
  const fragmentTab = open === null ? tabForFragment(fragment, view.tab) : null;
  useEffect(() => {
    if (fragmentTab === null || fragment === null) return;
    pendingFocus.current = document.getElementById(fragment) !== null ? fragment : TAB_HEADINGS[fragmentTab];
    onViewChange({ ...view, tab: fragmentTab }, null);
  }, [fragmentTab, fragment, view, onViewChange]);

  useEffect(() => {
    const id = pendingFocus.current;
    if (id === null) return;
    pendingFocus.current = null;
    const target = document.getElementById(id);
    if (target === null) return;
    target.scrollIntoView();
    target.focus();
  }, [tab]);

  // Opening a finding moves focus to its heading; closing it returns focus to its row's link,
  // or to the part of the report the address now names. Closing it by choosing a tab leaves
  // focus on that tab.
  useEffect(() => {
    if (openAnchor !== null) {
      lastOpen.current = openAnchor;
      // Show the detail from its top, Back link and all: the page's scroll padding keeps it clear
      // of the sticky header and tab bar. Scrolling to the heading alone (as focusing it, or the
      // browser following the link to it, would) leaves the Back link under the bar, so the
      // heading takes focus without scrolling, and the detail is scrolled to in the next frame,
      // after the browser's own scroll to the link's target.
      const heading = detailHeading.current;
      heading?.focus({ preventScroll: true });
      const frame = requestAnimationFrame(() => heading?.closest(".detail")?.scrollIntoView({ block: "start" }));
      return () => cancelAnimationFrame(frame);
    }
    const previous = lastOpen.current;
    lastOpen.current = null;
    if (previous === null) return;
    if (document.activeElement?.closest(".report-tabs") != null) return;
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
      document.getElementById(TAB_HEADINGS[tab])?.focus();
    }
  }, [openAnchor, tab]);

  // Closed <details> don't print their contents: open them for printing, then put them back.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      // Not the decision forms: they are screen-only controls, and opening one resets it.
      opened = Array.from(
        document.querySelectorAll<HTMLDetailsElement>(".report details:not([open]):not(.decision-form)"),
      );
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

  /** Shows a tab, closing any open finding; focus stays on the tab chosen. */
  function selectTab(next: ReportTab) {
    onViewChange({ ...view, tab: next }, null);
    // One message: a findings list says how many of it show (as the line beside its filters does).
    setAnnounced(isFindingsTab(next) ? findingsStatus(report, view.filters, next) : `Showing ${TAB_LABELS[next]}.`);
    // Start the new view at its top, just under the bar: when scrolled past it (the tab bar
    // stuck), rather than part-way down; and when it starts too near the bottom of the window to
    // see (a short window, a tall report header), so choosing a tab always shows something new.
    requestAnimationFrame(() => {
      const bar = document.querySelector(".report-tabs");
      const top = views.current?.getBoundingClientRect().top;
      if (bar === null || top === undefined) return;
      const under = bar.getBoundingClientRect().bottom;
      if (top < under) window.scrollBy(0, top - under);
      // To the top of the window: the scroll padding keeps it clear of the header and tab bar.
      else if (top > window.innerHeight - MIN_VIEW_SHOWN) views.current?.scrollIntoView({ block: "start" });
    });
  }

  const totals = tabCounts(report, NO_FILTERS);
  const counts: Partial<Record<ReportTab, number>> = {
    "fix-first": report.fixGroups.length,
    failed: totals.failed.total,
    "needs-human": totals["needs-human"].total,
    "not-tested": totals["not-tested"].total,
  };
  const fixGroups = fixGroupsOf(report);
  const shownOnScreen = (name: ReportTab) => (tab === name ? "report-view" : "report-view screen-hidden");

  return (
    <article className="report" aria-labelledby="report-heading">
      {/* The printed sheets' running header and footer (lib/print.ts escapes the report's text). */}
      <style>{printMarginCss(report.target.finalUrl, report.target.scannedAt)}</style>
      {header === "compact" ? (
        <CompactReportHeader report={report} pageKey={page.key} headingRef={headingRef} actions={actions} />
      ) : (
        <ReportHeader
          report={report}
          pageKey={page.key}
          imageUrl={page.imageUrl}
          headingRef={headingRef}
          actions={actions}
        />
      )}
      <ReportTabs
        current={tab}
        counts={counts}
        hrefFor={(name) => hrefFor({ ...view, tab: name })}
        onSelect={selectTab}
      />
      <p role="status" className="visually-hidden">
        {announced}
      </p>

      <div className="report-main page" ref={views}>
        {open !== null && findingTab !== null && (
          <FindingDetail
            entry={open}
            report={report}
            imageUrl={page.imageUrl}
            reflowImageUrl={page.reflowImageUrl}
            headingRef={detailHeading}
            back={{
              href: `${hrefFor({ ...view, tab: findingTab })}#${rowLinkId(open.anchor)}`,
              label: TAB_LABELS[findingTab],
              // The list's tab first (the address keeps the finding for now); the link then goes to the row.
              onClick: () => {
                if (view.tab !== findingTab) onViewChange({ ...view, tab: findingTab });
              },
            }}
            actions={
              // Exempt text isn't failed or for a human, so there is nothing to decide.
              open.state === "exempt" ? undefined : (
                // Keyed by the finding, so moving to another finding starts a fresh form.
                <DecisionControl
                  key={open.key}
                  page={report.target.requestedUrl}
                  finding={open.item.finding}
                  state={open.state}
                />
              )
            }
          />
        )}

        <div className={open !== null ? "screen-hidden" : undefined} data-testid="report-body">
          <section id="overview" className={shownOnScreen("overview")} aria-labelledby="overview-heading">
            <Overview report={report} />
          </section>
          <section id="fix-first" className={shownOnScreen("fix-first")} aria-labelledby="fix-first-heading">
            <FixFirstView groups={fixGroups.groups} problem={fixGroups.problem} />
          </section>
          <Findings
            report={report}
            page={page}
            view={view}
            tab={isFindingsTab(tab) ? tab : null}
            onViewChange={onViewChange}
            onAnnounce={setAnnounced}
          />
          <section id="structure" className={shownOnScreen("structure")} aria-labelledby="structure-heading">
            <StructureView
              report={report}
              humanHref={hrefFor({ ...view, tab: "needs-human", filters: { ...NO_FILTERS, probe: "structure" } })}
            />
          </section>
          <section id="keyboard" className={shownOnScreen("keyboard")} aria-labelledby="keyboard-heading">
            <KeyboardView
              report={report}
              imageUrl={page.imageUrl}
              failedHref={{
                keyboard: hrefFor({ ...view, tab: "failed", filters: { ...NO_FILTERS, probe: "keyboard" } }),
                voice: hrefFor({ ...view, tab: "failed", filters: { ...NO_FILTERS, probe: "voice" } }),
              }}
              humanHref={{
                keyboard: hrefFor({ ...view, tab: "needs-human", filters: { ...NO_FILTERS, probe: "keyboard" } }),
                voice: hrefFor({ ...view, tab: "needs-human", filters: { ...NO_FILTERS, probe: "voice" } }),
              }}
            />
          </section>
          <section id="reflow" className={shownOnScreen("reflow")} aria-labelledby="reflow-heading">
            <ReflowView
              report={report}
              reflowImageUrl={page.reflowImageUrl}
              failedHref={hrefFor({ ...view, tab: "failed", filters: { ...NO_FILTERS, probe: "reflow" } })}
              humanHref={hrefFor({ ...view, tab: "needs-human", filters: { ...NO_FILTERS, probe: "reflow" } })}
            />
          </section>
          <section id="coverage" className={`coverage ${shownOnScreen("coverage")}`} aria-labelledby="coverage-heading">
            <Coverage
              coverage={report.coverage}
              filters={view.coverage}
              onChange={(coverage) => onViewChange({ ...view, coverage })}
            />
          </section>
        </div>
      </div>
    </article>
  );
}
