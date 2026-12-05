// The Page structure tab: the page's headings as an outline, indented by level, and its landmark
// regions, as assistive technology gets them (the report's structure section), each with what a
// person should check about it. Screen reader users often move through a page by its headings
// and landmarks, so this is the page as they would skim it.
import { entriesFor, type Entry } from "@/lib/findings";
import type { Report } from "@/lib/report";
import { landmarkWords, structureSentence } from "@/lib/structure";
import { plural } from "@/lib/words";
import { EvidenceItem, EvidenceList, EvidenceNote, FindingLinks } from "./EvidenceList";
import { Card } from "./ui/Card";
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

  return (
    <>
      <h2 id="structure-heading" tabIndex={-1}>
        Page structure: headings and landmarks
      </h2>
      <p className="keyboard-lead" data-testid="structure-lead">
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

          <h3 id="outline-heading">Headings</h3>
          {structure.headings.length === 0 ? (
            <p>No headings were found on the page.</p>
          ) : (
            <Card as="ol" className="structure-outline" aria-labelledby="outline-heading">
              {structure.headings.map((heading) => (
                <li
                  key={heading.selector}
                  className="structure-heading"
                  style={{
                    marginInlineStart: `${(heading.level - 1) * 1.25}rem`,
                  }}
                >
                  <span className="structure-level">
                    <span className="visually-hidden">Level </span>H{heading.level}
                  </span>{" "}
                  {heading.text === "" ? <em>(no text)</em> : heading.text}
                  <Flags entries={about(heading.selector)} />
                </li>
              ))}
            </Card>
          )}

          <h3 id="landmarks-heading">Landmarks</h3>
          {structure.landmarks.length === 0 ? (
            <p>No landmarks were found on the page.</p>
          ) : (
            <EvidenceList labelledBy="landmarks-heading">
              {structure.landmarks.map((landmark) => (
                <EvidenceItem
                  key={landmark.selector}
                  selector={landmark.selector}
                  name={
                    <>
                      {landmarkWords(landmark.role)}
                      {landmark.name !== "" && <EvidenceNote> · &ldquo;{landmark.name}&rdquo;</EvidenceNote>}
                    </>
                  }
                />
              ))}
            </EvidenceList>
          )}

          {entries.some((e) => e.rule === "content-outside-landmarks") && (
            <>
              <h3 id="outside-heading">Outside every landmark</h3>
              <Flags entries={entries.filter((e) => e.rule === "content-outside-landmarks")} />
              {structure.outsideLimited && <p className="chart-note">Only the first 10 are listed.</p>}
            </>
          )}
        </>
      )}
    </>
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
