// Bars: a picture of numbers that are always written beside them, so hidden from assistive
// technology. Lengths are only known at run time, so they are inline widths.
import { barLength } from "@/lib/charts";

/**
 * One value as a fill along a track, as long as its share of `largest`; nothing is drawn for 0.
 * - "default": a chart's bar (the overview's bar lists, the landing page's preview).
 * - "thin": the line along the foot of a fix card.
 */
export function Bar({
  value,
  largest,
  size = "default",
}: {
  value: number;
  largest: number;
  size?: "default" | "thin";
}) {
  return (
    <span className={size === "thin" ? "fix-card-bar" : "bar-track"} aria-hidden="true">
      {value > 0 && <span className="bar-fill" style={{ width: `${barLength(value, largest) * 100}%` }} />}
    </span>
  );
}

export interface BarSegment {
  key: string;
  value: number;
  /** Its fill: the coverage status's class (globals.css, "coverage-seg-…"). */
  fill: string;
}

/**
 * Parts of one whole side by side, each as wide as its share of `total`: the coverage of every
 * WCAG criterion. Empty parts are left out. "large" on the landing page, "default" in a report.
 */
export function StackedBar({
  segments,
  total,
  size = "default",
}: {
  segments: readonly BarSegment[];
  total: number;
  size?: "default" | "large";
}) {
  return (
    <div
      className={size === "large" ? "coverage-bar" : "coverage-bar report-coverage-bar"}
      aria-hidden="true"
      data-testid="coverage-bar"
    >
      {segments.map((segment) =>
        segment.value <= 0 ? null : (
          <span
            key={segment.key}
            className={`coverage-seg ${segment.fill}`}
            data-key={segment.key}
            style={{ width: `${barLength(segment.value, total) * 100}%` }}
          />
        ),
      )}
    </div>
  );
}
