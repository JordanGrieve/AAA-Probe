// The Page structure tab: the page's headings as an outline, indented by level, and its landmark
// regions, as assistive technology gets them (the report's structure section), each with what a
// person should check about it. Screen reader users often move through a page by its headings
// and landmarks, so this is the page as they would skim it.
import { entriesFor, type Entry } from "@/lib/findings";
import type { Report } from "@/lib/report";
import { landmarkWords, structureSentence } from "@/lib/structure";
import { plural } from "@/lib/words";

interface Props {
  report: Report;
  /** The Needs a human tab, filtered to the page structure check. */
  humanHref: string;
}

export function StructureView({ report, humanHref }: Props) {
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
              <a href={humanHref}>{plural(structure.needsHuman.length, "item", "items")} for a person to check</a>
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
            <ol className="structure-outline card" aria-labelledby="outline-heading">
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
            </ol>
          )}

          <h3 id="landmarks-heading">Landmarks</h3>
          {structure.landmarks.length === 0 ? (
            <p>No landmarks were found on the page.</p>
          ) : (
            <ul className="tab-order card" aria-labelledby="landmarks-heading">
              {structure.landmarks.map((landmark) => (
                <li key={landmark.selector} className="tab-stop">
                  <div className="tab-stop-body">
                    <p className="tab-stop-name">
                      {landmarkWords(landmark.role)}
                      {landmark.name !== "" && <span className="tab-stop-role"> · &ldquo;{landmark.name}&rdquo;</span>}
                    </p>
                    <p className="tab-stop-selector">
                      <code className="selector">{landmark.selector}</code>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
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
  if (entries.length === 0) return null;
  return (
    <ul className="tab-stop-findings">
      {entries.map((entry) => (
        <li key={entry.key}>
          <a href={`#${entry.anchor}`}>
            {entry.item.kind === "rule" ? (entry.item.finding.messages[0] ?? entry.rule) : entry.rule}
          </a>{" "}
          <span className={`state-tag state-${entry.state}`}>Needs a human</span>
        </li>
      ))}
    </ul>
  );
}
