"use client";

// The three findings tabs, Failed, Needs a human and Not tested, of equal weight (the report's
// tab bar, ReportTabs, chooses between them). Exempt text (measured, but not required) is
// listed under Failed, so it is never out of sight.
//
// Each finding opens in place (Accordion): its ratio (or the check that found it), what it is, and
// what is required; inside, the fix to copy or what to look at, and a link to the finding's own
// page (#finding-<key>), which has the rest: the evidence, the element's code and a crop of the
// screenshot. The printout lists every finding with all of it, every tab one after another,
// whatever is showing on screen.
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
import { useId, useState } from "react";
import { describeElement, elementNoun } from "@/lib/element";
import { keyedTexts } from "@/lib/list-keys";
import type { NotTested, Report } from "@/lib/report";
import type { ViewState } from "@/lib/url-state";
import type { ViewPage } from "@/lib/view-page";
import {
  EXEMPT_TEXT,
  contrastProblem,
  formatRatio,
  formatRequired,
  humanLookAt,
  humanReviewReason,
  levelLimitLabel,
  notTestedReason,
  notTestedTitle,
  ownerLabel,
  ownersWords,
  plural,
  probeLabel,
  probeName,
  ruleFoundHeading,
  ruleHelpLinkText,
  ruleUndecided,
  unavailableFixReason,
  TAB_LABELS,
} from "@/lib/words";
import { Accordion, type AccordionItem } from "./Accordion";
import { ColourValue, ElementCode, quoted } from "./Bits";
import { CopyButton } from "./CopyButton";
import { shotFor } from "@/lib/crop";
import { Crop } from "./Crop";
import { Swatch } from "./Swatch";
import { Button } from "./ui/Button";
import { Pause } from "./ui/Pause";
import { LevelTag } from "./ui/Tag";
import { Unavailable } from "./ui/Unavailable";
import { ClearFilters, FilterSelect, LevelFilter } from "./ui/FilterSelect";

interface Props {
  report: Report;
  page: ViewPage;
  view: ViewState;
  /** The findings tab showing, or null when the report shows another tab (this part is then hidden on screen). */
  tab: Tab | null;
  onViewChange: (next: ViewState) => void;
  /** Says something in the report's one live region (ReportView), so nothing is said twice. */
  onAnnounce: (message: string) => void;
}

/** What the line beside the filters says, and what is announced when the list or its filters change. */
export function findingsStatus(report: Report, filters: Filters, tab: Tab): string {
  const filtered = anyFilter(filters);
  const active = tabCounts(report, filters)[tab];
  return (
    `${TAB_LABELS[tab]}: showing ${filtered ? `${active.shown} of ${active.total}` : `all ${active.total}`}.` +
    (filtered ? ` ${filterWords(filters)}` : "")
  );
}

/**
 * The id of a finding's button in its list. The detail's "Back" link points here, so the browser
 * lands on the button, which can take focus, when it follows the fragment.
 */
export function rowLinkId(anchor: string): string {
  return `row-${anchor}`;
}

/** What each list is, under its heading. */
const LEADS: Record<Tab, string> = {
  failed: "Each one was measured, or found by a rule. Open one for what to change.",
  "needs-human": "The scan found these but couldn’t decide. Open one for what to look at.",
  "not-tested": "None of it was measured, so none of it is counted as failed or as fine.",
};

export function Findings({ report, page, view, tab, onViewChange, onAnnounce }: Props) {
  const entries = entriesFor(report);
  const filters = view.filters;
  const filtered = anyFilter(filters);
  const counts = tabCounts(report, filters);
  const shown: Tab = tab ?? "failed";
  // An empty list says so and no more: no words about what is in it, and no filters. (The failed
  // tab's filters work on its exempt list too.)
  const empty = counts[shown].total === 0;
  const nothingToFilter = empty && (shown !== "failed" || counts.exempt.total === 0);

  const evidence = {
    report,
    imageUrl: page.imageUrl,
    reflowImageUrl: page.reflowImageUrl,
  };

  function changeFilters(next: Filters) {
    onViewChange({ ...view, filters: next });
    onAnnounce(findingsStatus(report, next, shown));
  }

  return (
    <section
      id="findings"
      aria-labelledby="findings-heading"
      className={tab === null ? "findings screen-hidden" : "findings"}
    >
      <h2 id="findings-heading" tabIndex={-1} className="view-heading screen-only">
        {TAB_LABELS[shown]}
      </h2>
      {!empty && <p className="band-lead screen-only">{LEADS[shown]}</p>}
      {page.screenshotProblem !== null && <p className="problem">{page.screenshotProblem}</p>}

      {!nothingToFilter && (
        <div className="findings-tools screen-only">
          <FilterForm report={report} filters={filters} onChange={changeFilters} />
          {/* Announced by the report's live region (onAnnounce), not here, so it is said once. */}
          <p className="filter-status">{findingsStatus(report, filters, shown)}</p>
        </div>
      )}

      {TABS.map((each) => (
        <div
          key={each}
          id={`panel-${each}`}
          className={each === shown ? "findings-panel" : "findings-panel screen-hidden"}
          data-tab={each}
        >
          <h2 className="print-only">
            {TAB_LABELS[each]} ({counts[each].total})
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
              <h3 id="exempt-heading" className="section-heading">
                Measured, but not required ({countText(counts.exempt, filtered)})
              </h3>
              <p>
                Text measured below the contrast WCAG asks for, where WCAG doesn&rsquo;t require it, such as text in a
                disabled control.
              </p>
              <EntryList
                entries={entries.filter((e) => e.state === "exempt")}
                filters={filters}
                empty="None on this page."
                headingLevel="h4"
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
  // The filters used less are behind a button: open when one of them is set (a shared address, a
  // count's link), until the person opens or shuts them.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const more = chosen ?? (filters.owner !== null || filters.rule !== null || filters.probe !== null);
  // Once one of them is used they stay out: clearing the last would hide the select in use.
  const changeMore = (next: Filters) => {
    setChosen(true);
    onChange(next);
  };
  const moreId = useId();
  return (
    <form className="filters" onSubmit={(event) => event.preventDefault()}>
      <fieldset>
        <legend className="visually-hidden">Filter the findings</legend>
        <div className="filter-line">
          <LevelFilter value={filters.level} onChange={(level) => onChange({ ...filters, level })} />
          <Button className="disclosure" aria-expanded={more} aria-controls={moreId} onClick={() => setChosen(!more)}>
            More filters
          </Button>
          <ClearFilters active={anyFilter(filters)} onClear={() => onChange(NO_FILTERS)} />
        </div>
        <div id={moreId} className="filter-fields" hidden={!more}>
          <FilterSelect
            id="filter-owner"
            label="Usually fixed by"
            anyLabel="Anyone"
            options={OWNERS.map((owner) => ({ value: owner, label: ownerLabel(owner) }))}
            value={filters.owner}
            onChange={(owner) => changeMore({ ...filters, owner })}
          />
          <FilterSelect
            id="filter-rule"
            label="Rule"
            anyLabel="All rules"
            options={rules.map(({ rule, count }) => ({ value: rule, label: `${rule} (${count})` }))}
            value={filters.rule}
            onChange={(rule) => changeMore({ ...filters, rule })}
          />
          <FilterSelect
            id="filter-probe"
            label="Found by"
            anyLabel="Any check"
            options={PROBES.map((probe) => ({ value: probe, label: probeLabel(probe) }))}
            value={filters.probe}
            onChange={(probe) => changeMore({ ...filters, probe })}
          />
        </div>
      </fieldset>
    </form>
  );
}

interface EvidenceProps {
  /** The report's screenshots (evidence, reflow.evidence): shotFor picks the one a finding's box is on. */
  report: Pick<Report, "evidence" | "reflow">;
  imageUrl: string | null;
  reflowImageUrl: string | null;
}

function EntryList({
  entries,
  filters,
  empty,
  headingLevel,
  ...evidence
}: { entries: Entry[]; filters: Filters; empty: string; headingLevel?: "h3" | "h4" } & EvidenceProps) {
  if (entries.length === 0) {
    return <p>{empty}</p>;
  }
  const shown = entries.filter((e) => matches(e, filters)).length;
  return (
    <>
      {shown === 0 && <p className="screen-only">None of these match the filters.</p>}
      <Accordion
        className="findings-list"
        headingLevel={headingLevel}
        bodies="opened"
        items={entries.map((e) => findingItem(e, !matches(e, filters), evidence))}
      />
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
        value: ratioRange(item.finding.worstRatio, item.finding.bestRatio),
        against: "a person decides",
      };
    case "rule": {
      const f = item.finding;
      if (f.probe !== "axe") {
        return { value: probeName(f.probe), against: entry.state === "needs-human" ? "a person decides" : "measured" };
      }
      return {
        value: probeName(f.probe),
        against:
          entry.state === "needs-human" ? "couldn’t decide" : f.impact === null ? "rule failed" : `${f.impact} impact`,
      };
    }
  }
}

/** "1.05:1 to 19.43:1", or one ratio when both read the same. */
function ratioRange(worst: number, best: number): string {
  const [from, to] = [formatRatio(worst), formatRatio(best)];
  return from === to ? from : `${from} to ${to}`;
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One finding as an item of the list: what its button says, what is in it, and its printout. */
function findingItem(
  entry: Entry,
  hidden: boolean,
  { report, imageUrl, reflowImageUrl }: EvidenceProps,
): AccordionItem {
  const item = entry.item;
  const shot = shotFor(item.finding, report, imageUrl, reflowImageUrl);
  const about = item.finding.about;
  const subject =
    item.kind === "rule" ? `${item.finding.rule} on ${describeElement(item.finding)}` : quoted(item.finding.text);
  const name = item.kind === "rule" ? item.finding.description : quoted(item.finding.text);
  const kind = capitalised(item.kind === "rule" ? describeElement(item.finding) : elementNoun(item.finding));
  const measure = measured(entry);
  return {
    key: entry.key,
    buttonId: rowLinkId(entry.anchor),
    className: hidden ? "finding screen-hidden" : "finding",
    data: { "data-key": entry.key, "data-state": entry.state },
    title: (
      <span className="finding-title">
        <span className="finding-value">{measure.value}</span>
        <Pause />
        <span>
          <span className="finding-name">{name}</span>
          <Pause />
          <span className="finding-kind">
            {kind}, {measure.against}
            {item.kind === "rule" && <>, {item.finding.rule}</>}
          </span>
          <Pause /> <LevelTag level={entry.level} className="finding-level" />
        </span>
      </span>
    ),
    body: (
      <div className="finding-body">
        <FindingBrief entry={entry} subject={subject} />
        <p className="finding-more">
          <a className="target-link" href={`#${entry.anchor}`}>
            See the whole finding<span className="visually-hidden">: {subject}</span>
          </a>
        </p>
      </div>
    ),
    // The whole finding, for the printout: on screen it is in the finding's detail.
    always: (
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
    ),
  };
}

/** What to do about a finding, in short: the fix to copy, or what a person should look at. */
function FindingBrief({ entry, subject }: { entry: Entry; subject: string }) {
  const item = entry.item;
  switch (item.kind) {
    case "contrast": {
      const f = item.finding;
      const sample = { ground: f.ground, text: f.text, fontSizePx: f.fontSizePx, fontWeight: f.fontWeight };
      if (item.state === "exempt") return <p>{EXEMPT_TEXT}</p>;
      return (
        <>
          <ul className="finding-swatches">
            <li data-role="now">
              <Swatch {...sample} ink={f.ink} title="Now" ratio={formatRatio(f.ratio)} />
            </li>
            {f.fixes.map((fix) => (
              <li key={fix.level} data-role="fix" data-level={fix.level}>
                <Swatch
                  {...sample}
                  ink={fix.colour}
                  title={`${fix.level} fix`}
                  ratio={formatRatio(fix.measuredRatio)}
                />
              </li>
            ))}
          </ul>
          {f.fixes.map((fix) => (
            <p key={fix.level} className="css-line">
              <code>{fix.css}</code>{" "}
              <CopyButton text={fix.css} label="Copy CSS" context={`${fix.level} fix for ${subject}`} />
            </p>
          ))}
          {keyedTexts(
            f.unavailableFixes.map((gap) => `No ${gap.level} fix shown. ${unavailableFixReason(gap.reason)}`),
          ).map(({ key, text }) => (
            <Unavailable key={key}>{text}</Unavailable>
          ))}
        </>
      );
    }
    case "contrast-review":
      return (
        <>
          <p>{humanReviewReason(item.finding)}</p>
          <p>
            <strong>What to do.</strong> {humanLookAt(item.finding)}
          </p>
        </>
      );
    case "rule": {
      const f = item.finding;
      return (
        <>
          <p>{f.about.summary}</p>
          {f.messages.length > 0 && (
            <ul>
              {keyedTexts(f.messages).map(({ key, text }) => (
                <li key={key}>{text}</li>
              ))}
            </ul>
          )}
          {item.state === "needs-human" && <p>{ruleUndecided(f.probe)}</p>}
          <p>
            <a href={f.helpUrl} className="target-link">
              {ruleHelpLinkText(f.probe, f.rule, f.helpUrl)}
            </a>
          </p>
        </>
      );
    }
  }
}

function RowEvidence({ entry }: { entry: Entry }) {
  const item = entry.item;
  switch (item.kind) {
    case "contrast": {
      const f = item.finding;
      const subject = quoted(f.text);
      return (
        <>
          <p>{item.state === "exempt" ? `Measured at ${formatRatio(f.ratio)}. ${EXEMPT_TEXT}` : contrastProblem(f)}</p>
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
                {keyedTexts(f.messages).map(({ key, text }) => (
                  <li key={key}>{text}</li>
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
      <p>Text the contrast check found but didn&rsquo;t measure, grouped by why.</p>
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
            className={groupHidden ? "split reason-group screen-hidden" : "split reason-group"}
            aria-labelledby={`reason-${group.reason}`}
            data-reason={group.reason}
          >
            <h3 id={`reason-${group.reason}`}>
              {notTestedTitle(group.reason)} ({plural(group.items.length, "item", "items")})
            </h3>
            <div>
              <p>{notTestedReason(group.reason)}</p>
              <ul className="not-tested-items">
                {group.items.map((item) => (
                  <li key={item.selector} className={notTestedMatches(item, filters) ? undefined : "screen-hidden"}>
                    {describeElement({ selector: item.selector, text: item.text })}{" "}
                    <code className="selector">{item.selector}</code>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        );
      })}
    </>
  );
}
