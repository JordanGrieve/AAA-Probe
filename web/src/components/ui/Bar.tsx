// A bar: a picture of a number that is always written beside it, so hidden from assistive
// technology. Its length is only known at run time, so it is an inline width.
import { barLength } from "@/lib/charts";

/** One value as a fill along a track, as long as its share of `largest`; nothing is drawn for 0. */
export function Bar({ value, largest }: { value: number; largest: number }) {
  return (
    <span className="bar-track" aria-hidden="true">
      {value > 0 && <span className="bar-fill" style={{ width: `${barLength(value, largest) * 100}%` }} />}
    </span>
  );
}
