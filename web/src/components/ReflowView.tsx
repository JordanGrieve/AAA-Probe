// The Narrow screen tab: the page laid out 320 pixels wide (the reflow check, WCAG 1.4.10), what
// reached past the window's right edge, and the screenshot taken at that width with each of those
// elements outlined and the window's edge marked. The outlines are decoration (hidden from
// assistive technology): the list says the same in words.
import { entriesFor, type Entry } from "@/lib/findings";
import { edgePlace, reflowSentence } from "@/lib/reflow";
import type { Report } from "@/lib/report";
import { CountLinks, EvidenceItem, EvidenceList } from "./EvidenceList";
import { ScreenshotMap } from "./ScreenshotMap";
import type { ViewTarget } from "./ViewLink";
import { StateTag } from "./ui/Tag";

interface Props {
  report: Report;
  reflowImageUrl: string | null;
  /** The Failed and Needs a human tabs, filtered to the reflow check. */
  failedTo: ViewTarget;
  humanTo: ViewTarget;
}

export function ReflowView({ report, reflowImageUrl, failedTo, humanTo }: Props) {
  const reflow = report.reflow;
  const entries = entriesFor(report).filter((e) => e.probe === "reflow");
  const evidence = reflow?.evidence ?? null;
  const edge = reflow === null ? null : edgePlace(reflow);

  return (
    <>
      <h2 id="reflow-heading" className="view-heading" tabIndex={-1}>
        Narrow screen: the page 320 pixels wide
      </h2>
      <p className="band-lead" data-testid="reflow-lead">
        {reflowSentence(reflow)}
      </p>
      {reflow !== null && (
        <>
          <ul className="keyboard-counts" data-testid="reflow-counts">
            <li>
              <CountLinks
                check="reflow"
                failed={reflow.failed.length}
                human={reflow.needsHuman.length}
                failedTo={failedTo}
                humanTo={humanTo}
              />
            </li>
          </ul>
          <p className="chart-note">
            WCAG Checker lays the page out again at this width and finds what reaches past the window&rsquo;s edge. It
            doesn&rsquo;t open menus or check that what is hidden at this width can still be reached: a person must
            check that.
          </p>
        </>
      )}

      <div className="reflow-columns">
        {evidence !== null && reflowImageUrl !== null && (
          <figure className="reflow-map">
            {/* A tall page scrolls inside this box, which takes focus so a keyboard can scroll it too. */}
            <div
              className="reflow-map-scroll"
              tabIndex={0}
              role="region"
              aria-label="Screenshot of the page 320 pixels wide"
            >
              <ScreenshotMap
                size="actual"
                image={evidence}
                imageUrl={reflowImageUrl}
                alt="Screenshot of the page 320 pixels wide, with what reaches past the window's right edge outlined. The list below names the same elements in words."
                markers={entries.map((entry) => ({
                  key: entry.key,
                  box: entry.item.finding.box,
                  failed: entry.state === "failed",
                }))}
              >
                {edge !== null && <span className="reflow-past" style={{ left: `${edge}%` }} />}
              </ScreenshotMap>
            </div>
            <figcaption className="chart-note">
              The whole width the page took at 320 pixels.
              {edge !== null && " The red line is the window's right edge: everything in the pink is past it."} Each
              element listed is outlined; one that failed has a dashed outline.
            </figcaption>
          </figure>
        )}

        {entries.length > 0 && (
          <div>
            <h3 id="reflow-list-heading" className="section-heading">
              What reached past the edge
            </h3>
            <EvidenceList labelledBy="reflow-list-heading">
              {entries.map((entry) => (
                <ReflowItem key={entry.key} entry={entry} />
              ))}
            </EvidenceList>
          </div>
        )}
      </div>
    </>
  );
}

function ReflowItem({ entry }: { entry: Entry }) {
  const message = entry.item.kind === "rule" ? (entry.item.finding.messages[0] ?? "") : "";
  return (
    <EvidenceItem
      selector={entry.item.finding.selector}
      name={
        <>
          {/* The link stands on its own, not in a sentence, so it is a target of its own size (2.5.5). */}
          <a href={`#${entry.anchor}`} className="target-link">
            {message}
          </a>{" "}
          <StateTag state={entry.state} />
        </>
      }
    />
  );
}
