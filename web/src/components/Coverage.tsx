"use client";

// The honest answer to "is that everything?": every WCAG 2.2 criterion at the levels audited,
// and how far automated checks reached it. Counts of criteria only: no percentage, no grade.
// Filtered rows are hidden on screen only, so a printout always has the full table.
import {
  coverageMatches,
  coverageStatusLabel,
  coverageStatusWords,
  coverageSummary,
  coverageSummaryText,
  rulesRanWords,
  type CriterionCoverage,
} from "@/lib/coverage";
import type { Report } from "@/lib/report";
import { COVERAGE_STATUSES, type CoverageFilters, type CoverageStatus } from "@/lib/url-state";
import { levelLimitLabel, plural } from "@/lib/words";

interface Props {
  coverage: Report["coverage"];
  filters: CoverageFilters;
  onChange: (next: CoverageFilters) => void;
}

export function Coverage({ coverage, filters, onChange }: Props) {
  const summary = coverageSummary(coverage);
  const shown = coverage.criteria.filter((c) => coverageMatches(c, filters)).length;
  const filtered = filters.status !== null || filters.level !== null;
  const levels = coverage.levels.join(", ");
  return (
    <section id="coverage" aria-labelledby="coverage-heading" className="coverage report-section">
      <h3 id="coverage-heading" tabIndex={-1}>
        Coverage: what automated checks reached
      </h3>
      <p className="coverage-summary">{coverageSummaryText(summary)}</p>
      <p>
        Even where a criterion is checked, the note says what a person still needs to look at. A criterion with no
        findings here hasn&rsquo;t been shown to be met: it means automated checks found nothing to report.
        {summary.obsolete.length > 0
          ? ` ${summary.obsolete.join(" and ")} ${summary.obsolete.length === 1 ? "is" : "are"} obsolete in WCAG 2.2, so there is nothing to check.`
          : ""}
      </p>
      <dl className="facts compact status-key">
        {COVERAGE_STATUSES.map((status) => (
          <div key={status}>
            <dt>{coverageStatusLabel(status)}</dt>
            <dd>{coverageStatusWords(status)}.</dd>
          </div>
        ))}
      </dl>

      <form className="filters screen-only" aria-labelledby="coverage-filters-heading" onSubmit={(event) => event.preventDefault()}>
        <h4 id="coverage-filters-heading">Filter the criteria</h4>
        <div className="filter-fields">
          <div className="field">
            <label htmlFor="coverage-status">Status</label>
            <select
              id="coverage-status"
              value={filters.status ?? ""}
              onChange={(event) =>
                onChange({ ...filters, status: event.currentTarget.value === "" ? null : (event.currentTarget.value as CoverageStatus) })
              }
            >
              <option value="">Every status</option>
              {COVERAGE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {coverageStatusLabel(status)} ({coverage.criteria.filter((c) => c.status === status).length})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="coverage-level">WCAG level</label>
            <select
              id="coverage-level"
              value={filters.level ?? ""}
              onChange={(event) =>
                onChange({ ...filters, level: event.currentTarget.value === "" ? null : (event.currentTarget.value as "A" | "AA") })
              }
            >
              <option value="">{levelLimitLabel(null)}</option>
              <option value="AA">{levelLimitLabel("AA")}</option>
              <option value="A">{levelLimitLabel("A")}</option>
            </select>
          </div>
        </div>
      </form>
      <p className="screen-only filter-status" role="status">
        {filtered
          ? `Showing ${shown} of ${plural(coverage.criteria.length, "criterion", "criteria")}.`
          : `Showing all ${plural(coverage.criteria.length, "criterion", "criteria")}.`}
      </p>

      <div className="table-scroll" role="region" aria-labelledby="coverage-caption" tabIndex={0}>
        <table className="coverage-table">
          <caption id="coverage-caption">WCAG 2.2 success criteria at levels {levels}</caption>
          <thead>
            <tr>
              <th scope="col" className="col-criterion">Criterion</th>
              <th scope="col" className="col-level">Level</th>
              <th scope="col" className="col-status">Status</th>
              <th scope="col">What a person checks</th>
              <th scope="col" className="col-rules">Rules that ran</th>
              <th scope="col" className="col-findings">Findings on this page</th>
            </tr>
          </thead>
          <tbody>
            {coverage.criteria.map((c) => (
              <CriterionRow key={c.criterion} criterion={c} hidden={!coverageMatches(c, filters)} />
            ))}
          </tbody>
        </table>
      </div>
      {shown === 0 && <p className="screen-only">No criteria match the filters.</p>}
    </section>
  );
}

function CriterionRow({ criterion: c, hidden }: { criterion: CriterionCoverage; hidden: boolean }) {
  const rules = rulesRanWords(c);
  return (
    <tr className={hidden ? "screen-hidden" : undefined} data-criterion={c.criterion} data-status={c.status}>
      <th scope="row">
        {c.criterion} {c.name}
      </th>
      <td>{c.level}</td>
      <td>{coverageStatusLabel(c.status)}</td>
      <td>{c.note}</td>
      <td>
        {rules.length === 0 ? (
          "None"
        ) : (
          <ul>
            {rules.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </td>
      <td>
        {c.status === "obsolete"
          ? "Nothing to check"
          : c.rules.length === 0
            ? "Not checked by automation"
            : c.failed === 0 && c.needsHuman === 0
              ? "No findings"
              : `${c.failed} failed, ${c.needsHuman} for a person to decide`}
      </td>
    </tr>
  );
}
