// The indigo band a scan is watched on (ScanPage, CheckPage), and the number it leads with.
import type { ReactNode } from "react";
import { Pause } from "./ui/Pause";

/** The band, for what has no scan to watch: the scan pages' messages. */
export function ScanBand({ children }: { children: ReactNode }) {
  return (
    <div className="band band-deep scan-band">
      <div className="container">{children}</div>
    </div>
  );
}

/** How far a scan has got, drawn large: "3 of 4" over "steps done". */
export function ScanCount({ count, of, what }: { count: number; of: number; what: string }) {
  return (
    <p className="scan-count">
      <span className="scan-count-figure">
        {count} of {of}
        <Pause />
      </span>
      {what}
    </p>
  );
}
