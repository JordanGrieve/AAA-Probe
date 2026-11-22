"use client";

// Every finding, in three tabs of equal weight: Failed, Needs a human, Not tested. Exempt text
// (measured, but not required) is listed under the tabs, so it is never out of sight.
//
// The tabs follow the WAI-ARIA Authoring Practices tabs pattern: one tab stop for the tab list,
// Left and Right arrows (and Home and End) move between tabs and show their panel. On screen
// only the active panel shows; in print every panel shows, one after another, and the tab list
// and filters are hidden (globals.css).
//
// Filters live in the address (lib/url-state.ts), so a filtered view can be shared. Rows that
// don't match are hidden on screen only, so a printout always has every finding.
import { useRef, type KeyboardEvent } from "react";
import {
  CONTRAST_RULE,
  NO_FILTERS,
  OWNERS,
  PROBES,
  TABS,
  anyFilter,
  entriesFor,
  matches,
  notTestedByReason,
  notTestedMatches,
  ruleOptions,
  tabCounts,
  type Entry,
  type Filters,
  type Tab,
  type TabCount,
} from "@/lib/findings";
import { describeElement } from "@/lib/element";
import type { NotTested, Report } from "@/lib/report";
import type { ViewState } from "@/lib/url-state";
import type { ViewPage } from "@/lib/view-page";
import {
  contrastProblem,
  formatRatio,
  formatRequired,
  humanReviewReason,
  levelLimitLabel,
  notTestedReason,
  notTestedTitle,
  ownerLabel,
  ownersWords,
  plural,
  probeLabel,
} from "@/lib/words";
import { ColourValue, ElementCode, quoted } from "./Bits";
import { CopyButton } from "./CopyButton";
import { Crop } from "./Crop";
import { DecisionStatus } from "./DecisionControl";

interface Props {
  report: Report;
  page: ViewPage;
  view: ViewState;
  onViewChange: (next: ViewState) => void;
}

const TAB_NAMES: Record<Tab, string> = {
  failed: "Failed",
  "needs-human": "Needs a human",
  "not-tested": "Not tested",
};

/**
 * The id of a row's link to its detail. The detail's "Back" link points here, so the browser
 * lands on the link, which can take focus, when it follows the fragment.
 */
export function rowLinkId(anchor: string): string {
  return `row-${anchor}`;
}

function countText({ shown, total }: TabCount, filtered: boolean): string {
  return filtered ? `${shown} of ${total}` : `${total}`;
}

export function Findings({ report, page, view, onViewChange }: Props) {
  const entries = entriesFor(report);
  const filters = view.filters;
  const filtered = anyFilter(filters);
  const counts = tabCounts(report, filters);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ failed: null, "needs-human": null, "not-tested": null });

  function selectTab(tab: Tab, focus: boolean) {
    onViewChange({ ...view, tab });
    if (focus) tabRefs.current[tab]?.focus();
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, tab: Tab) {
    const index = TABS.indexOf(tab);
    let next: Tab | undefined;
    if (event.key === "ArrowRight") next = TABS[(index + 1) % TABS.length];
    else if (event.key === "ArrowLeft") next = TABS[(index - 1 + TABS.length) % TABS.length];
    else if (event.key === "Home") next = TABS[0];
    else if (event.key === "End") next = TABS[TABS.length - 1];
    if (next !== undefined) {
      event.preventDefault();
      selectTab(next, true);
    }
  }

  const evidence = { evidence: report.evidence, imageUrl: page.imageUrl, pageUrl: report.target.requestedUrl };
  const active = counts[view.tab];
  const status =
    `${TAB_NAMES[view.tab]}: showing ${filtered ? `${active.shown} of ${active.total}` : `all ${active.total}`}.` +
    (filtered ? ` ${filterWords(filters)}` : "");

  return (
    <section id="findings" aria-labelledby="findings-heading" className="report-section">
      <h3 id="findings-heading" tabIndex={-1}>
        Findings
      </h3>
      {page.screenshotProblem !== null && <p className="problem">{page.screenshotProblem}</p>}

      <FilterForm report={report} filters={filters} onChange={(next) => onViewChange({ ...view, filters: next })} />
      <p className="screen-only filter-status" role="status">
        {status}
      </p>

      <div className="tabs screen-only" role="tablist" aria-label="Findings by state">
        {TABS.map((tab) => (
          <button
            key={tab}
            ref={(element) => {
              tabRefs.current[tab] = element;
            }}
            type="button"
            role="tab"
            id={`tab-${tab}`}
            aria-selected={view.tab === tab}
            aria-controls={`panel-${tab}`}
            tabIndex={view.tab === tab ? 0 : -1}
            className="tab"
            onClick={() => selectTab(tab, false)}
            onKeyDown={(event) => onTabKey(event, tab)}
          >
            {TAB_NAMES[tab]} ({countText(counts[tab], filtered)})
          </button>
        ))}
      </div>

      {TABS.map((tab) => (
        <div
          key={tab}
          role="tabpanel"
          id={`panel-${tab}`}
          aria-labelledby={`tab-${tab}`}
          tabIndex={0}
          className={view.tab === tab ? "tab-panel" : "tab-panel screen-hidden"}
          data-tab={tab}
        >
          <h4 className="print-only">
            {TAB_NAMES[tab]} ({counts[tab].total})
          </h4>
          {tab === "not-tested" ? (
            <NotTestedPanel items={report.notTested} filters={filters} />
          ) : (
            <EntryList
              entries={entries.filter((e) => e.state === tab)}
              filters={filters}
              empty={tab === "failed" ? "Nothing on this page is in the failed list." : "Nothing on this page needs a human decision."}
              {...evidence}
            />
          )}
        </div>
      ))}

      <section className="finding-section" aria-labelledby="exempt-heading" data-section="exempt">
        <h4 id="exempt-heading">Measured, but not required ({countText(counts.exempt, filtered)})</h4>
        <p>
          Text measured below the contrast WCAG asks for, where WCAG doesn&rsquo;t require it, such as text in a disabled
          control.
        </p>
        <EntryList
          entries={entries.filter((e) => e.state === "exempt")}
          filters={filters}
          empty="None on this page."
          {...evidence}
        />
      </section>
    </section>
  );
}

function filterWords(filters: Filters): string {
  const parts: string[] = [];
  if (filters.level !== null) parts.push(`level ${levelLimitLabel(filters.level)}`);
  if (filters.owner !== null) parts.push(`fixed by ${ownerLabel(filters.owner).toLowerCase()}`);
  if (filters.rule !== null) parts.push(`rule ${filters.rule}`);
  if (filters.probe !== null) parts.push(`found by ${probeLabel(filters.probe)}`);
  return `Filtered to ${parts.join(", ")}.`;
}

function FilterForm({ report, filters, onChange }: { report: Report; filters: Filters; onChange: (next: Filters) => void }) {
  const rules = ruleOptions(report);
  if (filters.rule !== null && !rules.some((r) => r.rule === filters.rule)) {
    rules.push({ rule: filters.rule, count: 0 });
  }
  return (
    <form className="filters screen-only" aria-labelledby="filters-heading" onSubmit={(event) => event.preventDefault()}>
      <h4 id="filters-heading">Filter the findings</h4>
      <div className="filter-fields">
        <div className="field">
          <label htmlFor="filter-level">WCAG level</label>
          <select
            id="filter-level"
            value={filters.level ?? ""}
            onChange={(event) => onChange({ ...filters, level: event.currentTarget.value === "" ? null : (event.currentTarget.value as "A" | "AA") })}
          >
            <option value="">{levelLimitLabel(null)}</option>
            <option value="AA">{levelLimitLabel("AA")}</option>
            <option value="A">{levelLimitLabel("A")}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-owner">Usually fixed by</label>
          <select
            id="filter-owner"
            value={filters.owner ?? ""}
            onChange={(event) =>
              onChange({ ...filters, owner: event.currentTarget.value === "" ? null : (event.currentTarget.value as Filters["owner"]) })
            }
          >
            <option value="">Anyone</option>
            {OWNERS.map((owner) => (
              <option key={owner} value={owner}>
                {ownerLabel(owner)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-rule">Rule</label>
          <select
            id="filter-rule"
            value={filters.rule ?? ""}
            onChange={(event) => onChange({ ...filters, rule: event.currentTarget.value === "" ? null : event.currentTarget.value })}
          >
            <option value="">All rules</option>
            {rules.map(({ rule, count }) => (
              <option key={rule} value={rule}>
                {rule} ({count})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-probe">Found by</label>
          <select
            id="filter-probe"
            value={filters.probe ?? ""}
            onChange={(event) =>
              onChange({ ...filters, probe: event.currentTarget.value === "" ? null : (event.currentTarget.value as Filters["probe"]) })
            }
          >
            <option value="">Either check</option>
            {PROBES.map((probe) => (
              <option key={probe} value={probe}>
                {probeLabel(probe)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {anyFilter(filters) && (
        <p>
          <button type="button" className="button" onClick={() => onChange(NO_FILTERS)}>
            Clear the filters
          </button>
        </p>
      )}
    </form>
  );
}

interface EvidenceProps {
  evidence: Report["evidence"];
  imageUrl: string | null;
  /** The page as scanned (target.requestedUrl): what decisions are recorded against. */
  pageUrl: string;
}

function EntryList({ entries, filters, empty, ...evidence }: { entries: Entry[]; filters: Filters; empty: string } & EvidenceProps) {
  if (entries.length === 0) {
    return <p>{empty}</p>;
  }
  const shown = entries.filter((e) => matches(e, filters)).length;
  return (
    <>
      {shown === 0 && <p className="screen-only">None of these match the filters.</p>}
      <ol className="findings">
        {entries.map((e) => (
          <Row key={e.key} entry={e} hidden={!matches(e, filters)} {...evidence} />
        ))}
      </ol>
    </>
  );
}

function Row({ entry, hidden, evidence, imageUrl, pageUrl }: { entry: Entry; hidden: boolean } & EvidenceProps) {
  const item = entry.item;
  const about = item.finding.about;
  const subject = item.kind === "axe" ? `${item.finding.rule} on ${describeElement(item.finding)}` : quoted(item.finding.text);
  const heading = item.kind === "axe" ? item.finding.description : quoted(item.finding.text);
  return (
    <li className={hidden ? "finding card screen-hidden" : "finding card"} data-key={entry.key} data-state={entry.state}>
      <div className="finding-head">
        <h5>{heading}</h5>
        <p className="finding-tags">
          <span className="tag">Level {entry.level}</span>
          <span className="tag">{item.kind === "axe" ? "axe-core" : "Contrast"}</span>
        </p>
      </div>
      <div className="finding-body">
        <div className="finding-text">
          <ElementCode facts={item.finding} context={`for ${subject}`} />
          <p>{about.summary}</p>
          <p className="finding-meta">
            Affects {about.affects}. Usually fixed by: {ownersWords(about.owners).toLowerCase()}. Level {entry.level}.
          </p>
          <RowEvidence entry={entry} />
          {entry.state !== "exempt" && <DecisionStatus page={pageUrl} finding={item.finding} state={entry.state} />}
          <p className="row-link screen-only">
            <a href={`#${entry.anchor}`} id={rowLinkId(entry.anchor)} className="button button-small">
              Details<span className="visually-hidden">: {subject}</span>
            </a>
          </p>
        </div>
        <div className="finding-crop">
          <Crop box={item.finding.box} evidence={evidence} imageUrl={imageUrl} subject={subject} />
        </div>
      </div>
    </li>
  );
}

function RowEvidence({ entry }: { entry: Entry }) {
  const item = entry.item;
  switch (item.kind) {
    case "contrast": {
      const f = item.finding;
      const subject = quoted(f.text);
      return (
        <>
          <p>
            {item.state === "exempt"
              ? `Measured at ${formatRatio(f.ratio)}, but WCAG doesn't require contrast here: it is text in a disabled control.`
              : contrastProblem(f)}
          </p>
          <p>
            Text <ColourValue colour={f.ink} /> on background <ColourValue colour={f.ground} /> (the worst pixel behind it).
          </p>
          {f.fixes.length > 0 && (
            <ul className="fixes">
              {f.fixes.map((fix) => (
                <li key={fix.level}>
                  {fix.level} fix: <code>{fix.css}</code> reaches {formatRatio(fix.measuredRatio)}.{" "}
                  <CopyButton text={fix.css} label="Copy CSS" context={`${fix.level} fix for ${subject}`} />
                </li>
              ))}
            </ul>
          )}
        </>
      );
    }
    case "contrast-review": {
      const f = item.finding;
      return (
        <>
          <p>{humanReviewReason(f)}</p>
          <p>
            Text <ColourValue colour={f.ink} /> on background <ColourValue colour={f.worstGround} /> at the worst pixel:{" "}
            {formatRatio(f.worstRatio)} there, {formatRatio(f.bestRatio)} at the best; required {formatRequired(f.requiredAa)}{" "}
            (AA), {formatRequired(f.requiredAaa)} (AAA).
          </p>
        </>
      );
    }
    case "axe": {
      const f = item.finding;
      return (
        <>
          <p>
            Found by axe-core rule <code>{f.rule}</code>.
            {item.state === "needs-human" ? " axe-core couldn't decide this one, so a person needs to check it." : ""}
          </p>
          {f.messages.length > 0 && (
            <>
              <p>What axe-core found:</p>
              <ul>
                {f.messages.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </>
          )}
        </>
      );
    }
  }
}

/** Not-tested items, grouped by reason, each reason explained once. */
function NotTestedPanel({ items, filters }: { items: NotTested[]; filters: Filters }) {
  if (items.length === 0) {
    return <p>Every piece of text the contrast check found was measured.</p>;
  }
  const shown = items.filter((item) => notTestedMatches(item, filters));
  return (
    <>
      <p>
        Text the contrast check found but didn&rsquo;t measure, grouped by why. None of it was checked, so none of it is
        counted as failed or as fine.
      </p>
      {(filters.level !== null || filters.owner !== null) && (
        <p className="screen-only">
          The level and owner filters don&rsquo;t apply here: these items weren&rsquo;t measured, so they have no level
          or owner. All of them come from the {CONTRAST_RULE} rule.
        </p>
      )}
      {shown.length === 0 && <p className="screen-only">None of these match the filters.</p>}
      {notTestedByReason(items).map((group) => {
        const groupHidden = !group.items.some((item) => notTestedMatches(item, filters));
        return (
          <section
            key={group.reason}
            className={groupHidden ? "reason-group screen-hidden" : "reason-group"}
            aria-labelledby={`reason-${group.reason}`}
            data-reason={group.reason}
          >
            <h5 id={`reason-${group.reason}`}>
              {notTestedTitle(group.reason)} ({plural(group.items.length, "item", "items")})
            </h5>
            <p>{notTestedReason(group.reason)}</p>
            <ul className="not-tested-items">
              {group.items.map((item) => (
                <li key={item.selector} className={notTestedMatches(item, filters) ? undefined : "screen-hidden"}>
                  {describeElement({ selector: item.selector, text: item.text })} <code className="selector">{item.selector}</code>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
