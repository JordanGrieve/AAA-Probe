"use client";

// The honest answer to "is that everything?": every WCAG 2.2 criterion at the levels audited,
// and how far automated checks reached it, in WCAG's four principles, each opening in place.
// Counts of criteria only: no percentage, no grade. Filtered criteria are hidden on screen only,
// and every principle is open in print, so a printout always has the full list.
import {
  coverageFound,
  coverageMatches,
  coverageStatusLabel,
  coverageSummary,
  coverageSummaryText,
  criteriaHeading,
  rulesRanWords,
  type CriterionCoverage,
} from "@/lib/coverage";
import { principleOf } from "@/lib/charts";
import type { Report } from "@/lib/report";
import { COVERAGE_STATUSES, NO_COVERAGE_FILTERS, type CoverageFilters, type CoverageStatus } from "@/lib/url-state";
import { PRINCIPLE_NAMES, plural, pluralWord } from "@/lib/words";
import { Accordion } from "./Accordion";
import { Pause } from "./ui/Pause";
import { ClearFilters, FilterChoice, LevelFilter } from "./ui/FilterSelect";

interface Props {
  coverage: Report["coverage"];
  filters: CoverageFilters;
  onChange: (next: CoverageFilters) => void;
}

export function Coverage({ coverage, filters, onChange }: Props) {
  const summary = coverageSummary(coverage);
  const criteria = coverage.criteria;
  // An obsolete criterion is listed, but there is nothing to check in it, so no count includes it.
  // Asked for by name (a shared address), it is what is listed, so it is what is counted.
  const counted = criteria.filter((c) => (c.status === "obsolete") === (filters.status === "obsolete"));
  const shown = counted.filter((c) => coverageMatches(c, filters)).length;
  const filtered = filters.status !== null || filters.level !== null;
  const all = plural(counted.length, "criterion", "criteria");
  const countOf = (status: CoverageStatus) => criteria.filter((c) => c.status === status).length;
  const principles = (["1", "2", "3", "4"] as const)
    .map((key) => ({ key, criteria: criteria.filter((c) => principleOf(c.criterion) === key) }))
    .filter((principle) => principle.criteria.length > 0);
  return (
    <>
      <h2 id="coverage-heading" className="view-heading" tabIndex={-1}>
        {criteriaHeading(summary)}
      </h2>
      <p className="band-lead coverage-summary">{coverageSummaryText(summary)}</p>
      <p className="coverage-note">
        Even where a criterion is checked, the note says what a person still needs to look at. A criterion with no
        findings here hasn&rsquo;t been shown to be met: it means automated checks found nothing to report.
        {summary.obsolete.length > 0
          ? ` ${summary.obsolete.join(" and ")} ${pluralWord(summary.obsolete.length, "is", "are")} obsolete in WCAG 2.2, so there is nothing to check.`
          : ""}
      </p>

      <form className="filters screen-only" onSubmit={(event) => event.preventDefault()}>
        <fieldset>
          <legend className="visually-hidden">Filter the criteria</legend>
          <div className="filter-line">
            <FilterChoice
              label="Status"
              anyLabel="Every status"
              options={COVERAGE_STATUSES.filter((status) => status !== "obsolete").map((status) => ({
                value: status,
                label: `${coverageStatusLabel(status)} (${countOf(status)})`,
              }))}
              value={filters.status}
              onChange={(status) => onChange({ ...filters, status })}
            />
          </div>
          <div className="filter-line">
            <LevelFilter value={filters.level} onChange={(level) => onChange({ ...filters, level })} />
            <ClearFilters active={filtered} onClear={() => onChange(NO_COVERAGE_FILTERS)} />
          </div>
        </fieldset>
      </form>
      <p className="screen-only filter-status" role="status">
        {filtered ? `Showing ${shown} of ${all}.` : `Showing all ${all}.`}
      </p>

      <Accordion
        className="coverage-list"
        items={principles.map((principle) => {
          const matching = principle.criteria.filter((c) => coverageMatches(c, filters)).length;
          return {
            key: principle.key,
            className: "coverage-principle",
            title: (
              <span className="finding-title">
                <span className="finding-value">{PRINCIPLE_NAMES[principle.key]}</span>
                <Pause />
                <span className="finding-kind">
                  {filtered
                    ? `${matching} of ${plural(principle.criteria.length, "criterion", "criteria")}`
                    : plural(principle.criteria.length, "criterion", "criteria")}
                </span>
              </span>
            ),
            body: (
              <>
                {matching === 0 && <p className="screen-only">None of these match the filters.</p>}
                <ul className="criteria">
                  {principle.criteria.map((c) => (
                    <Criterion key={c.criterion} criterion={c} hidden={!coverageMatches(c, filters)} />
                  ))}
                </ul>
              </>
            ),
          };
        })}
      />
    </>
  );
}

function Criterion({ criterion: c, hidden }: { criterion: CriterionCoverage; hidden: boolean }) {
  const rules = rulesRanWords(c);
  return (
    <li
      className={hidden ? "criterion screen-hidden" : "criterion"}
      data-criterion={c.criterion}
      data-status={c.status}
    >
      <span className={`coverage-key coverage-key-${c.status}`} aria-hidden="true" />
      <div className="criterion-name">
        <h4>
          {c.criterion} {c.name}
        </h4>
        <p>
          Level {c.level}. {coverageStatusLabel(c.status)}.
        </p>
      </div>
      <div className="criterion-note">
        <p>{c.note}</p>
        <p>
          <strong>On this page:</strong> {coverageFound(c)}.
        </p>
        {rules.length > 0 && <p className="criterion-rules">Rules that ran. {rules.join(". ")}.</p>}
      </div>
    </li>
  );
}
