// A group of WCAG criteria as tiles, one each, with its number: the landing page's picture of how
// far a scan reaches. The group's status is drawn as a solid, striped or empty tile, as on the
// report's Coverage tab, and said in words by the heading beside it.
import type { CoverageStatus } from "@/lib/url-state";
import type { CriterionCoverage } from "@/lib/coverage";

export function CoverageTiles({
  status,
  criteria,
  label,
}: {
  status: CoverageStatus;
  criteria: readonly CriterionCoverage[];
  /** What the group is called, naming the list. */
  label: string;
}) {
  return (
    <ul className="coverage-tiles" aria-label={label}>
      {criteria.map((c) => (
        <li key={c.criterion} className={`coverage-tile coverage-tile-${status}`}>
          {c.criterion}
          <span className="visually-hidden"> {c.name}</span>
        </li>
      ))}
    </ul>
  );
}
