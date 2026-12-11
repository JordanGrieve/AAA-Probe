"use client";

// A list whose items open in place: the landing page's questions, the report's findings, the
// coverage's principles. Each item is a heading with a button in it that shows or hides what is
// under it: the WAI-ARIA accordion pattern. A heading inside a <summary> is dropped by some
// screen readers; a button inside a heading keeps both. The first item starts open.
// Without JavaScript everything shows, so nothing is out of reach without it. An item
// slides and fades open, but only once one has been used, so nothing moves as the page loads; with
// reduced motion, at once (globals.css, "Accordion").
import { useId, useState, type ReactNode } from "react";
import { useHydrated } from "./useHydrated";

export interface AccordionItem {
  key: string;
  /** The button's words. Phrasing content only: it is inside a button. */
  title: ReactNode;
  body: ReactNode;
  /** The button's id, for a link that comes back to it. */
  buttonId?: string;
  className?: string;
  /** More for the item's <li>: a data-… attribute. */
  data?: Record<`data-${string}`, string>;
  /** Said or drawn in the item whether it is open or not (a finding's printout). */
  always?: ReactNode;
}

export function Accordion({
  items,
  bodies = "all",
  headingLevel: Heading = "h3",
  className,
}: {
  items: readonly AccordionItem[];
  /**
   * "opened": an item's body is in the page only once it has been opened, for a long list of heavy
   * ones (each finding draws its colours on canvases). Until React starts they are all there, for
   * a page without JavaScript. "all": always there, as words a search engine should read are.
   */
  bodies?: "all" | "opened";
  headingLevel?: "h3" | "h4";
  className?: string;
}) {
  const hydrated = useHydrated();
  const id = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(items.slice(0, 1).map(keyOf)));
  const [seen, setSeen] = useState<ReadonlySet<string>>(open);
  const [used, setUsed] = useState(false);

  function toggle(key: string) {
    setUsed(true);
    setSeen((now) => new Set(now).add(key));
    setOpen((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  const classes = ["accordion", used ? "accordion-moving" : "", className ?? ""].filter((name) => name !== "");
  return (
    <ul className={classes.join(" ")}>
      {items.map((item, index) => {
        const shown = !hydrated || open.has(item.key);
        const panel = `${id}-panel-${index}`;
        return (
          // Until React starts, an item that starts shut is marked, and the CSS shuts it when the
          // page has JavaScript (data-js, app/layout.tsx): so it is shut from the first paint and
          // nothing moves when React takes over. Without JavaScript the mark does nothing.
          <li
            key={item.key}
            className={item.className === undefined ? "accordion-item" : `accordion-item ${item.className}`}
            data-starts-shut={!hydrated && !open.has(item.key) ? "" : undefined}
            {...item.data}
          >
            <Heading className="accordion-heading">
              <button
                type="button"
                id={item.buttonId}
                className="accordion-button"
                aria-expanded={shown}
                aria-controls={panel}
                onClick={() => toggle(item.key)}
              >
                {item.title}
              </button>
            </Heading>
            <div id={panel} className="accordion-panel" hidden={!shown}>
              <div className="accordion-body">
                {bodies === "all" || !hydrated || seen.has(item.key) ? item.body : null}
              </div>
            </div>
            {item.always}
          </li>
        );
      })}
    </ul>
  );
}

const keyOf = (item: AccordionItem) => item.key;
