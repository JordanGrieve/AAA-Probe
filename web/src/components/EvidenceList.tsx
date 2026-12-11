// What a check found on the page, element by element, as a list: the Keyboard tab's
// tab stops, the Narrow screen tab's elements past the edge, the Page structure tab's landmarks.
// Each item names the element and gives its selector, with links to the findings about it.
import type { ReactNode } from "react";
import type { Entry } from "@/lib/findings";
import { plural } from "@/lib/words";
import { StateTag } from "./ui/Tag";
import { ViewLink, type ViewTarget } from "./ViewLink";

/** The list, named by its heading. "ol" when the order means something (the tab order). */
export function EvidenceList({
  as: List = "ul",
  labelledBy,
  children,
}: {
  as?: "ol" | "ul";
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <List className="ruled evidence-list" aria-labelledby={labelledBy}>
      {children}
    </List>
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
  state,
  hidden = false,
  children,
}: {
  number?: number;
  /** Colours the number: red for a failure, orange for something to check, otherwise the accent. */
  state?: "failed" | "check" | undefined;
  /** Left out on screen (it is still printed). */
  hidden?: boolean;
  name: ReactNode;
  selector: string;
  children?: ReactNode;
}) {
  return (
    <li className={hidden ? "evidence-item screen-hidden" : "evidence-item"} data-index={number}>
      {number !== undefined && (
        <span className="evidence-number" data-state={state} aria-hidden="true">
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

/**
 * A check's counts as links to its lists: "3 failures, 2 items for a person", each opening the
 * Failed or Needs a human tab filtered to the check, in place (ViewLink).
 */
export function CountLinks({
  check,
  failed,
  human,
  failedTo,
  humanTo,
}: {
  /** The check they are from, so the same count of two checks is two different links (2.4.9). */
  check: string;
  failed: number;
  human: number;
  failedTo: ViewTarget;
  humanTo: ViewTarget;
}) {
  return (
    <>
      <ViewLink className="target-link" to={failedTo}>
        {plural(failed, "failure", "failures")}
        <span className="visually-hidden">{` from the ${check} check`}</span>
      </ViewLink>
      ,{" "}
      <ViewLink className="target-link" to={humanTo}>
        {plural(human, "item", "items")} for a person
        <span className="visually-hidden">{` from the ${check} check`}</span>
      </ViewLink>
    </>
  );
}

/** Links to findings, each with the tag of the list it is in. Nothing when there are none. */
export function FindingLinks({
  entries,
  textOf,
  about,
}: {
  entries: readonly Entry[];
  textOf: (entry: Entry) => string;
  /** What they are about, said to screen readers, where the same finding is listed about several things. */
  about?: string;
}) {
  if (entries.length === 0) return null;
  return (
    <ul className="finding-links">
      {entries.map((entry) => (
        <li key={entry.key}>
          <a className="target-link" href={`#${entry.anchor}`}>
            {textOf(entry)}
            {about !== undefined && <span className="visually-hidden">{`, ${about}`}</span>}
          </a>{" "}
          <StateTag state={entry.state} />
        </li>
      ))}
    </ul>
  );
}
