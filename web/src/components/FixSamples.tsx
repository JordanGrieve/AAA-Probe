// The samples beside a fix that clears failures: the text as it is now and with the fix.
import type { GroupView } from "@/lib/derive";
import { SwatchPair } from "./Swatch";

/**
 * A contrast fix's samples: the text now, an arrow and the text with its fix. Pictures: the words
 * beside them carry the meaning. A rule's fix has nothing to draw.
 */
export function FixSamples({ group }: { group: GroupView }) {
  const now = group.kind === "contrast" ? group.now[0] : undefined;
  if (group.kind !== "contrast" || now === undefined) return null;
  return (
    <span className="fix-samples">
      <SwatchPair now={now} fixed={group.fixes[0]?.swatches[0]} />
    </span>
  );
}
