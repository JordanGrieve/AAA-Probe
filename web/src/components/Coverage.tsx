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
import { barLength, barTotal, coverageBars } from "@/lib/charts";
import type { Report } from "@/lib/report";
import { COVERAGE_STATUSES, type CoverageFilters, type CoverageStatus } from "@/lib/url-state";
import { levelLimitLabel, plural, pluralWord } from "@/lib/words";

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
  const bars = coverageBars(coverage);
  const total = barTotal(bars.bars);
  return (
    <>
      <h2 id="coverage-heading" tabIndex={-1}>
        Coverage: what automated checks reached
      </h2>
      {/* Every criterion as one bar, drawn as the landing page draws it: checked solid, partly
          checked striped, not checked empty, so the parts differ by fill as well as colour. A
          picture of the counts written under it. */}
      <div className="coverage-bar report-coverage-bar" aria-hidden="true" data-testid="coverage-bar">
        {bars.bars.map((bar) =>
          bar.value === 0 ? null : (
            <span
              key={bar.key}
              className={`coverage-seg ${SEGMENTS[bar.key as CoverageStatus]}`}
              data-key={bar.key}
              style={{ width: `${barLength(bar.value, total) * 100}%` }}
            />
          ),
        )}
      </div>
      <p className="coverage-counts" data-testid="coverage-counts">
        {bars.bars.map((bar, index) => (
          <span key={bar.key} className="coverage-count">
            {index > 0 && " · "}
            <span className={`coverage-key ${SEGMENTS[bar.key as CoverageStatus]}`} aria-hidden="true" />{" "}
            <strong>{bar.value}</strong> {COUNT_WORDS[bar.key as keyof typeof COUNT_WORDS]}
          </span>
        ))}
        {summary.obsolete.length > 0 &&
          ` · ${summary.obsolete.join(" and ")} ${pluralWord(summary.obsolete.length, "is", "are")} obsolete`}
      </p>
      <p className="coverage-summary">{coverageSummaryText(summary)}</p>
      <p>
        Even where a criterion is checked, the note says what a person still needs to look at. A criterion with no
        findings here hasn&rsquo;t been shown to be met: it means automated checks found nothing to report.
        {summary.obsolete.length > 0
          ? ` ${summary.obsolete.join(" and ")} ${pluralWord(summary.obsolete.length, "is", "are")} obsolete in WCAG 2.2, so there is nothing to check.`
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

      <form
        className="filters screen-only"
        aria-label="Filter the criteria"
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="filter-fields">
          <div className="field">
            <label htmlFor="coverage-status">Status</label>
            <select
              id="coverage-status"
              value={filters.status ?? ""}
              onChange={(event) =>
                onChange({
                  ...filters,
                  status: event.currentTarget.value === "" ? null : (event.currentTarget.value as CoverageStatus),
                })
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
              <th scope="col" className="col-criterion">
                Criterion
              </th>
              <th scope="col" className="col-level">
                Level
              </th>
              <th scope="col" className="col-status">
                Status
              </th>
              <th scope="col">What a person checks</th>
              <th scope="col" className="col-rules">
                Rules that ran
              </th>
              <th scope="col" className="col-findings">
                Findings on this page
              </th>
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
    </>
  );
}

/** Each status's fill, shared with the landing page's bar (globals.css, "coverage-seg"). */
const SEGMENTS: Record<CoverageStatus, string> = {
  checked: "coverage-seg-checked",
  "partly-checked": "coverage-seg-partly",
  "not-checked": "coverage-seg-not",
  obsolete: "coverage-seg-obsolete",
};

/** What each part of the bar counts, after its number. */
const COUNT_WORDS = {
  checked: "checked",
  "partly-checked": "partly checked",
  "not-checked": "only a person can test",
} as const;

function CriterionRow({ criterion: c, hidden }: { criterion: CriterionCoverage; hidden: boolean }) {
  const rules = rulesRanWords(c);
  return (
    <tr className={hidden ? "screen-hidden" : undefined} data-criterion={c.criterion} data-status={c.status}>
      <th scope="row">
        {c.criterion} {c.name}
      </th>
      <td>{c.level}</td>
      <td>
        <span className="status-cell">
          <span className={`coverage-key ${SEGMENTS[c.status]}`} aria-hidden="true" />
          {coverageStatusLabel(c.status)}
        </span>
      </td>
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
