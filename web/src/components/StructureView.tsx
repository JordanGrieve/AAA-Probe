// The Page structure tab: the page's headings as an outline, indented by level, and its landmark
// regions, as assistive technology gets them (the report's structure section), each with what a
// person should check about it. Screen reader users often move through a page by its headings
// and landmarks, so this is the page as they would skim it.
import { entriesFor, type Entry } from "@/lib/findings";
import type { Report } from "@/lib/report";
import { landmarkTree, landmarkWords, structureSentence, type LandmarkNode } from "@/lib/structure";
import { plural } from "@/lib/words";
import { FindingLinks } from "./EvidenceList";
import { ViewLink, type ViewTarget } from "./ViewLink";

interface Props {
  report: Report;
  /** The Needs a human tab, filtered to the page structure check. */
  humanTo: ViewTarget;
}

export function StructureView({ report, humanTo }: Props) {
  const structure = report.structure;
  const entries = entriesFor(report).filter((e) => e.probe === "structure");
  const about = (selector: string) => entries.filter((e) => e.item.finding.selector === selector);
  const wholePage = about("html");
  const outside = entries.filter((e) => e.rule === "content-outside-landmarks");

  return (
    <>
      <h2 id="structure-heading" className="view-heading" tabIndex={-1}>
        How the page is laid out for a screen reader
      </h2>
      <p className="band-lead" data-testid="structure-lead">
        {structureSentence(structure)}
      </p>
      {structure !== null && (
        <>
          <ul className="keyboard-counts" data-testid="structure-counts">
            <li>
              <ViewLink className="target-link" to={humanTo}>
                {plural(structure.needsHuman.length, "item", "items")} for a person to check
              </ViewLink>
            </li>
          </ul>
          <p className="chart-note">
            Read from Chromium&rsquo;s accessibility tree: the headings and regions a screen reader announces, and which
            people jump between to skim a page. Whether they match what the page shows is for a person to judge (WCAG
            1.3.1); nothing here is marked failed.
          </p>
          {wholePage.length > 0 && <Flags entries={wholePage} />}

          <div className="structure-columns">
            <div>
              <h3 id="outline-heading" className="section-heading">
                Headings
              </h3>
              {structure.headings.length === 0 ? (
                <p>No headings were found on the page.</p>
              ) : (
                <ol className="structure-outline" aria-labelledby="outline-heading">
                  {structure.headings.map((heading) => {
                    const flags = about(heading.selector);
                    return (
                      <li
                        key={heading.selector}
                        className={flags.length > 0 ? "structure-heading structure-flagged" : "structure-heading"}
                        style={{ "--outline-depth": heading.level - 1 } as React.CSSProperties}
                      >
                        <span className="structure-level">
                          <span className="visually-hidden">Level </span>H{heading.level}
                        </span>{" "}
                        <div>
                          {heading.text === "" ? <em>(no text)</em> : heading.text}
                          <Flags entries={flags} />
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            <div>
              <h3 id="landmarks-heading" className="section-heading">
                Landmarks
              </h3>
              {structure.landmarks.length === 0 ? (
                <p>No landmarks were found on the page.</p>
              ) : (
                <Landmarks nodes={landmarkTree(structure.landmarks)} labelledBy="landmarks-heading" />
              )}
              {outside.length > 0 && (
                <div className="landmark structure-flagged">
                  <h4 id="outside-heading">Outside every landmark</h4>
                  <Flags entries={outside} />
                  {structure.outsideLimited && <p className="chart-note">Only the first 10 are listed.</p>}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}

/** The landmarks as boxes, one inside another where their selectors show it (lib/structure.ts). */
function Landmarks({ nodes, labelledBy }: { nodes: readonly LandmarkNode[]; labelledBy?: string }) {
  return (
    <ul className="landmarks" aria-labelledby={labelledBy}>
      {nodes.map(({ landmark, inside }) => (
        <li key={landmark.selector} className="landmark">
          <p>
            <strong>{landmarkWords(landmark.role)}</strong>
            {landmark.name !== "" && <> &ldquo;{landmark.name}&rdquo;</>}
          </p>
          <p>
            <code className="selector">{landmark.selector}</code>
          </p>
          {inside.length > 0 && <Landmarks nodes={inside} />}
        </li>
      ))}
    </ul>
  );
}

/** What a person should check, each linking to its finding. */
function Flags({ entries }: { entries: Entry[] }) {
  return (
    <FindingLinks
      entries={entries}
      textOf={(entry) => (entry.item.kind === "rule" ? (entry.item.finding.messages[0] ?? entry.rule) : entry.rule)}
    />
  );
}
