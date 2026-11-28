// What a check found on the page, element by element, as a list in a card: the Keyboard tab's
// tab stops, the Narrow screen tab's elements past the edge, the Page structure tab's landmarks.
// Each item names the element and gives its selector, with links to the findings about it.
import type { ReactNode } from "react";
import type { Entry } from "@/lib/findings";
import { StateTag } from "./ui/Tag";
import { Card } from "./ui/Card";

/** The list, named by its heading. "ol" when the order means something (the tab order). */
export function EvidenceList({
  as = "ul",
  labelledBy,
  children,
}: {
  as?: "ol" | "ul";
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <Card as={as} className="evidence-list" aria-labelledby={labelledBy}>
      {children}
    </Card>
  );
}

/**
 * One element: its name (with anything said after it), its selector, then `children` (the
 * findings about it). `number` is drawn in a circle before it, as decoration: say it in `name`.
 */
export function EvidenceItem({
  number,
  name,
  selector,
  children,
}: {
  number?: number;
  name: ReactNode;
  selector: string;
  children?: ReactNode;
}) {
  return (
    <li className="evidence-item" data-index={number}>
      {number !== undefined && (
        <span className="evidence-number" aria-hidden="true">
          {number}
        </span>
      )}
      <div className="evidence-body">
        <p className="evidence-name">{name}</p>
        <p className="evidence-selector">
          <code className="selector">{selector}</code>
        </p>
        {children}
      </div>
    </li>
  );
}

/** Words said after an element's name, quieter: " · link". */
export function EvidenceNote({ children }: { children: ReactNode }) {
  return <span className="evidence-note">{children}</span>;
}

/** Links to findings, each with the tag of the list it is in. Nothing when there are none. */
export function FindingLinks({ entries, textOf }: { entries: readonly Entry[]; textOf: (entry: Entry) => string }) {
  if (entries.length === 0) return null;
  return (
    <ul className="finding-links">
      {entries.map((entry) => (
        <li key={entry.key}>
          <a className="target-link" href={`#${entry.anchor}`}>
            {textOf(entry)}
          </a>{" "}
          <StateTag state={entry.state} />
        </li>
      ))}
    </ul>
  );
}
