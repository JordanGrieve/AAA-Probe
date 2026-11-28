// One fix that clears failures, as a card in the overview's "Fixes that clear the most" chart:
// the text as it is now and with the fix (FixSamples), the change and what it touches, how many
// failures it clears, and a thin bar of that against the largest. The landing page's preview
// shows the same samples beside its own shorter words.
import type { TopFixes } from "@/lib/charts";
import type { GroupView } from "@/lib/derive";
import { pluralWord, probeLabel } from "@/lib/words";
import { SwatchPair } from "./Swatch";
import { Tag } from "./ui/Tag";
import { Bar } from "./ui/Bar";

/**
 * A fix group's samples: for a contrast fix, the text now, an arrow and the text with its fix;
 * for a rule, its level in a tile. Pictures: the words beside them carry the meaning.
 */
export function FixSamples({ group }: { group: GroupView }) {
  const now = group.kind === "contrast" ? group.now[0] : undefined;
  const fixed = group.kind === "contrast" ? group.fixes[0]?.swatches[0] : undefined;
  return (
    <span className="fix-card-samples">
      {now !== undefined && fixed !== undefined ? (
        <SwatchPair now={now} fixed={fixed} />
      ) : (
        <Tag tone="accent" size="tile-large" aria-hidden="true">
          {group.level ?? "?"}
        </Tag>
      )}
    </span>
  );
}

/** One fix as a card: before and after samples, the change, what it touches, and how many failures it clears. */
export function FixCard({ bar, largest }: { bar: TopFixes["bars"][number]; largest: number }) {
  const group: GroupView = bar.group;
  return (
    <li className="fix-card bar-row" data-key={bar.key}>
      <FixSamples group={group} />
      <div className="fix-card-text">
        <p className="fix-card-title bar-label">{bar.label}</p>
        <p className="fix-card-why">
          {group.affected}
          {group.kind === "contrast" ? " · verified in the page" : ` · ${probeLabel(group.probe)} rule ${group.rule}`} ·
          level {bar.level}
        </p>
      </div>
      <p className="fix-card-count">
        <span className="bar-value">{bar.value}</span>
        <span className="fix-card-unit">{pluralWord(bar.value, "failure it clears", "failures it clears")}</span>
      </p>
      {/* Kept for the bar's length, against the largest: a thin bar along the card's foot. */}
      <Bar size="thin" value={bar.value} largest={largest} />
    </li>
  );
}
