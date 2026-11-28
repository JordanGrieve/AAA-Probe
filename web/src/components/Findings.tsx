"use client";

// The three findings tabs, Failed, Needs a human and Not tested, of equal weight (the report's
// tab bar, ReportTabs, chooses between them). Exempt text (measured, but not required) is
// listed under Failed, so it is never out of sight.
//
// Each finding is one row and one link, to its detail (#finding-<key>): a sample of its colours,
// its text and what kind of element it is, what was measured against what is required, its
// level, and an arrow. The rest (the problem in words, the evidence, the element's code and a
// crop of the screenshot) is in the detail, and in the printout, which lists every finding with
// all of it, every tab one after another, whatever is showing on screen.
//
// Filters live in the address (lib/url-state.ts), so a filtered view can be shared. Rows that
// don't match are hidden on screen only, so a printout always has every finding.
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
import { describeElement, elementNoun } from "@/lib/element";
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
  ruleFoundHeading,
  type RuleProbe,
  ruleUndecided,
} from "@/lib/words";
import { ColourValue, ElementCode, quoted } from "./Bits";
import { CopyButton } from "./CopyButton";
import { shotFor } from "@/lib/crop";
import { Crop } from "./Crop";
import { DecisionStatus } from "./DecisionControl";
import { Swatch } from "./Swatch";

interface Props {
  report: Report;
  page: ViewPage;
  view: ViewState;
  /** The findings tab showing, or null when the report shows another tab (this part is then hidden on screen). */
  tab: Tab | null;
  onViewChange: (next: ViewState) => void;
}

export const TAB_NAMES: Record<Tab, string> = {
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

export function Findings({ report, page, view, tab, onViewChange }: Props) {
  const entries = entriesFor(report);
  const filters = view.filters;
  const filtered = anyFilter(filters);
  const counts = tabCounts(report, filters);
  const shown: Tab = tab ?? "failed";

  const evidence = {
    report,
    imageUrl: page.imageUrl,
    reflowImageUrl: page.reflowImageUrl,
    pageUrl: report.target.requestedUrl,
  };
  const active = counts[shown];
  const status =
    `${TAB_NAMES[shown]}: showing ${filtered ? `${active.shown} of ${active.total}` : `all ${active.total}`}.` +
    (filtered ? ` ${filterWords(filters)}` : "");

  return (
    <section
      id="findings"
      aria-labelledby="findings-heading"
      className={tab === null ? "findings screen-hidden" : "findings"}
    >
      <h2 id="findings-heading" tabIndex={-1} className="screen-only">
        {TAB_NAMES[shown]}
      </h2>
      {page.screenshotProblem !== null && <p className="problem">{page.screenshotProblem}</p>}

      <div className="findings-tools screen-only">
        <FilterForm report={report} filters={filters} onChange={(next) => onViewChange({ ...view, filters: next })} />
        <p className="filter-status" role="status">
          {status}
        </p>
      </div>

      {TABS.map((each) => (
        <div
          key={each}
          id={`panel-${each}`}
          className={each === shown ? "findings-panel" : "findings-panel screen-hidden"}
          data-tab={each}
        >
          <h2 className="print-only">
            {TAB_NAMES[each]} ({counts[each].total})
          </h2>
          {each === "not-tested" ? (
            <NotTestedPanel items={report.notTested} filters={filters} />
          ) : (
            <EntryList
              entries={entries.filter((e) => e.state === each)}
              filters={filters}
              empty={
                each === "failed"
                  ? "Nothing on this page is in the failed list."
                  : "Nothing on this page needs a human decision."
              }
              {...evidence}
            />
          )}
          {each === "failed" && (
            <section className="finding-section" aria-labelledby="exempt-heading" data-section="exempt">
              <h3 id="exempt-heading">Measured, but not required ({countText(counts.exempt, filtered)})</h3>
              <p>
                Text measured below the contrast WCAG asks for, where WCAG doesn&rsquo;t require it, such as text in a
                disabled control.
              </p>
              <EntryList
                entries={entries.filter((e) => e.state === "exempt")}
                filters={filters}
                empty="None on this page."
                {...evidence}
              />
            </section>
          )}
        </div>
      ))}
    </section>
  );
}

function countText({ shown, total }: TabCount, filtered: boolean): string {
  return filtered ? `${shown} of ${total}` : `${total}`;
}

function filterWords(filters: Filters): string {
  const parts: string[] = [];
  if (filters.level !== null) parts.push(`level ${levelLimitLabel(filters.level)}`);
  if (filters.owner !== null) parts.push(`fixed by ${ownerLabel(filters.owner).toLowerCase()}`);
  if (filters.rule !== null) parts.push(`rule ${filters.rule}`);
  if (filters.probe !== null) parts.push(`found by ${probeLabel(filters.probe)}`);
  return `Filtered to ${parts.join(", ")}.`;
}

function FilterForm({
  report,
  filters,
  onChange,
}: {
  report: Report;
  filters: Filters;
  onChange: (next: Filters) => void;
}) {
  const rules = ruleOptions(report);
  if (filters.rule !== null && !rules.some((r) => r.rule === filters.rule)) {
    rules.push({ rule: filters.rule, count: 0 });
  }
  return (
    <form className="filters" aria-label="Filter the findings" onSubmit={(event) => event.preventDefault()}>
      <div className="filter-fields">
        <div className="field">
          <label htmlFor="filter-level">WCAG level</label>
          <select
            id="filter-level"
            value={filters.level ?? ""}
            onChange={(event) =>
              onChange({
                ...filters,
                level: event.currentTarget.value === "" ? null : (event.currentTarget.value as "A" | "AA"),
              })
            }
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
              onChange({
                ...filters,
                owner: event.currentTarget.value === "" ? null : (event.currentTarget.value as Filters["owner"]),
              })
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
            onChange={(event) =>
              onChange({ ...filters, rule: event.currentTarget.value === "" ? null : event.currentTarget.value })
            }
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
              onChange({
                ...filters,
                probe: event.currentTarget.value === "" ? null : (event.currentTarget.value as Filters["probe"]),
              })
            }
          >
            <option value="">Any check</option>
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
  /** The report's screenshots (evidence, reflow.evidence): shotFor picks the one a finding's box is on. */
  report: Pick<Report, "evidence" | "reflow">;
  imageUrl: string | null;
  reflowImageUrl: string | null;
  /** The page as scanned (target.requestedUrl): what decisions are recorded against. */
  pageUrl: string;
}

function EntryList({
  entries,
  filters,
  empty,
  ...evidence
}: { entries: Entry[]; filters: Filters; empty: string } & EvidenceProps) {
  if (entries.length === 0) {
    return <p>{empty}</p>;
  }
  const shown = entries.filter((e) => matches(e, filters)).length;
  return (
    <>
      {shown === 0 && <p className="screen-only">None of these match the filters.</p>}
      <ol className="findings-list card">
        {entries.map((e) => (
          <Row key={e.key} entry={e} hidden={!matches(e, filters)} {...evidence} />
        ))}
      </ol>
    </>
  );
}

/** What the row says was measured, and what is required, in a few words. */
function measured(entry: Entry): { value: string; against: string } {
  const item = entry.item;
  switch (item.kind) {
    case "contrast": {
      const f = item.finding;
      if (entry.state === "exempt") return { value: formatRatio(f.ratio), against: "not required here" };
      return f.criteria.includes("1.4.3")
        ? { value: formatRatio(f.ratio), against: `needs ${formatRequired(f.requiredAa)} (1.4.3)` }
        : { value: formatRatio(f.ratio), against: `needs ${formatRequired(f.requiredAaa)} (1.4.6)` };
    }
    case "contrast-review":
      return {
        value: `${formatRatio(item.finding.worstRatio)} to ${formatRatio(item.finding.bestRatio)}`,
        against: "a person decides",
      };
    case "rule": {
      const f = item.finding;
      if (f.probe !== "axe") {
        return {
          value: f.probe === "keyboard" ? "keyboard walk" : "voice control",
          against: entry.state === "needs-human" ? "a person decides" : "measured",
        };
      }
      return {
        value: "axe-core",
        against:
          entry.state === "needs-human" ? "couldn't decide" : f.impact === null ? "rule failed" : `${f.impact} impact`,
      };
    }
  }
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Row({
  entry,
  hidden,
  report,
  imageUrl,
  reflowImageUrl,
  pageUrl,
}: { entry: Entry; hidden: boolean } & EvidenceProps) {
  const item = entry.item;
  const shot = shotFor(item.finding, report, imageUrl, reflowImageUrl);
  const about = item.finding.about;
  const subject =
    item.kind === "rule" ? `${item.finding.rule} on ${describeElement(item.finding)}` : quoted(item.finding.text);
  const name = item.kind === "rule" ? item.finding.description : quoted(item.finding.text);
  const kind =
    item.kind === "rule"
      ? `${capitalised(describeElement(item.finding))} · ${item.finding.rule}`
      : `${capitalised(elementNoun(item.finding))} · ${item.kind === "contrast" ? "text contrast" : "contrast for a person"}`;
  const measure = measured(entry);
  return (
    <li className={hidden ? "finding screen-hidden" : "finding"} data-key={entry.key} data-state={entry.state}>
      <a href={`#${entry.anchor}`} id={rowLinkId(entry.anchor)} className="finding-row">
        <span className="finding-tile" aria-hidden="true">
          <RowTile entry={entry} />
        </span>
        <span className="finding-what">
          <span className="finding-name">{name}</span>
          <span className="finding-kind">{kind}</span>
        </span>
        <span className="finding-measure">
          <span className="finding-value">{measure.value}</span>
          <span className="finding-against">{measure.against}</span>
        </span>
        <span className="level-box">
          <span className="visually-hidden">Level </span>
          {entry.level}
        </span>
        <span className="finding-chevron" aria-hidden="true" />
      </a>
      {entry.state !== "exempt" && <DecisionStatus page={pageUrl} finding={item.finding} state={entry.state} />}
      {/* The rest of the finding, for the printout: on screen it is in the finding's detail. */}
      <div className="finding-print print-only">
        <ElementCode facts={item.finding} context={`for ${subject}`} />
        <p>{about.summary}</p>
        <p className="finding-meta">
          Affects {about.affects}. Usually fixed by: {ownersWords(about.owners).toLowerCase()}. Level {entry.level}.
        </p>
        <RowEvidence entry={entry} />
        <div className="finding-crop">
          <Crop box={item.finding.box} evidence={shot.evidence} imageUrl={shot.imageUrl} subject={subject} />
        </div>
      </div>
    </li>
  );
}

/**
 * The row's small sample: the text's colours on its background (a picture), or a tile for a rule:
 * code for axe-core's, the Tab key for the keyboard walk, quotation marks for voice control.
 */
function RowTile({ entry }: { entry: Entry }) {
  const item = entry.item;
  switch (item.kind) {
    case "contrast":
      return (
        <Swatch
          ink={item.finding.ink}
          ground={item.finding.ground}
          title="Now"
          ratio={null}
          text={item.finding.text}
          size="small"
        />
      );
    case "contrast-review":
      return (
        <Swatch
          ink={item.finding.ink}
          ground={item.finding.worstGround}
          title="Now"
          ratio={null}
          text={item.finding.text}
          size="small"
        />
      );
    case "rule":
      return <span className="rule-tile">{RULE_TILES[item.finding.probe]}</span>;
  }
}

const RULE_TILES: Record<RuleProbe, string> = {
  axe: "</>",
  keyboard: "⇥",
  voice: "“ ”",
  reflow: "↔",
  structure: "H",
  alt: "Alt",
};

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
            Text <ColourValue colour={f.ink} /> on background <ColourValue colour={f.ground} /> (the worst pixel behind
            it).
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
            {formatRatio(f.worstRatio)} there, {formatRatio(f.bestRatio)} at the best; required{" "}
            {formatRequired(f.requiredAa)} (AA), {formatRequired(f.requiredAaa)} (AAA).
          </p>
        </>
      );
    }
    case "rule": {
      const f = item.finding;
      return (
        <>
          <p>
            Found by {probeLabel(f.probe)} rule <code>{f.rule}</code>.
            {item.state === "needs-human" ? ` ${ruleUndecided(f.probe)}` : ""}
          </p>
          {f.messages.length > 0 && (
            <>
              <p>{ruleFoundHeading(f.probe)}:</p>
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
            className={groupHidden ? "reason-group card screen-hidden" : "reason-group card"}
            aria-labelledby={`reason-${group.reason}`}
            data-reason={group.reason}
          >
            <h3 id={`reason-${group.reason}`}>
              {notTestedTitle(group.reason)} ({plural(group.items.length, "item", "items")})
            </h3>
            <p>{notTestedReason(group.reason)}</p>
            <ul className="not-tested-items">
              {group.items.map((item) => (
                <li key={item.selector} className={notTestedMatches(item, filters) ? undefined : "screen-hidden"}>
                  {describeElement({ selector: item.selector, text: item.text })}{" "}
                  <code className="selector">{item.selector}</code>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
