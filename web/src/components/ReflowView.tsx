// The Narrow screen tab: the page laid out 320 pixels wide (the reflow check, WCAG 1.4.10), what
// reached past the window's right edge, and the screenshot taken at that width with each of those
// elements outlined and the window's edge marked. The outlines are decoration (hidden from
// assistive technology): the list says the same in words.
import { entriesFor, type Entry } from "@/lib/findings";
import { markerPlace } from "@/lib/keyboard";
import { edgePlace, reflowSentence } from "@/lib/reflow";
import type { Report } from "@/lib/report";
import { plural } from "@/lib/words";

interface Props {
  report: Report;
  reflowImageUrl: string | null;
  /** The Failed and Needs a human tabs, filtered to the reflow check. */
  failedHref: string;
  humanHref: string;
}

export function ReflowView({ report, reflowImageUrl, failedHref, humanHref }: Props) {
  const reflow = report.reflow;
  const entries = entriesFor(report).filter((e) => e.probe === "reflow");
  const evidence = reflow?.evidence ?? null;
  const edge = reflow === null ? null : edgePlace(reflow);
  const placed = entries.map((entry) => ({ entry, place: markerPlace(entry.item.finding.box, evidence) }));

  return (
    <>
      <h2 id="reflow-heading" tabIndex={-1}>
        Narrow screen: the page 320 pixels wide
      </h2>
      <p className="keyboard-lead" data-testid="reflow-lead">
        {reflowSentence(reflow)}
      </p>
      {reflow !== null && (
        <>
          <ul className="keyboard-counts" data-testid="reflow-counts">
            <li>
              <a href={failedHref}>{plural(reflow.failed.length, "failure", "failures")}</a>,{" "}
              <a href={humanHref}>{plural(reflow.needsHuman.length, "item", "items")} for a person</a>
            </li>
          </ul>
          <p className="chart-note">
            WCAG Checker lays the page out again at this width and finds what reaches past the window&rsquo;s edge. It
            doesn&rsquo;t open menus or check that what is hidden at this width can still be reached: a person must
            check that.
          </p>
        </>
      )}

      {evidence !== null && reflowImageUrl !== null && (
        <figure className="reflow-map">
          {/* A tall page scrolls inside this box, which takes focus so a keyboard can scroll it too. */}
          <div
            className="reflow-map-scroll"
            tabIndex={0}
            role="region"
            aria-label="Screenshot of the page 320 pixels wide"
          >
            <div
              className="tab-map-frame reflow-map-frame"
              style={{ aspectRatio: `${evidence.width} / ${evidence.height}`, width: `${evidence.width}px` }}
            >
              {/* A plain img: the screenshot is a local file or object URL, with no optimiser to go through. */}
              <img
                className="tab-map-image"
                src={reflowImageUrl}
                alt="Screenshot of the page 320 pixels wide, with what reaches past the window's right edge outlined. The list below names the same elements in words."
              />
              <div aria-hidden="true">
                {edge !== null && <span className="reflow-edge" style={{ left: `${edge}%` }} />}
                {placed.map(({ entry, place }) =>
                  place === null ? null : (
                    <span
                      key={entry.key}
                      className={entry.state === "failed" ? "tab-marker tab-marker-failed" : "tab-marker"}
                      style={{
                        left: `${place.left}%`,
                        top: `${place.top}%`,
                        width: `${place.width}%`,
                        height: `${place.height}%`,
                      }}
                    />
                  ),
                )}
              </div>
            </div>
          </div>
          <figcaption className="chart-note">
            The whole width the page took at 320 pixels.
            {edge !== null && " The red line is the window's right edge: everything right of it is past the edge."} Each
            element listed below is outlined; one that failed has a dashed outline.
          </figcaption>
        </figure>
      )}

      {entries.length > 0 && (
        <>
          <h3 id="reflow-list-heading">What reached past the edge</h3>
          <ul className="tab-order card" aria-labelledby="reflow-list-heading">
            {entries.map((entry) => (
              <ReflowItem key={entry.key} entry={entry} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function ReflowItem({ entry }: { entry: Entry }) {
  const finding = entry.item.finding;
  const message = entry.item.kind === "rule" ? (entry.item.finding.messages[0] ?? "") : "";
  return (
    <li className="tab-stop">
      <div className="tab-stop-body">
        <p className="tab-stop-name">
          <a href={`#${entry.anchor}`}>{message}</a>{" "}
          <span className={`state-tag state-${entry.state}`}>
            {entry.state === "failed" ? "Failed" : "Needs a human"}
          </span>
        </p>
        <p className="tab-stop-selector">
          <code className="selector">{finding.selector}</code>
        </p>
      </div>
    </li>
  );
}
