"use client";

// The landing page's questions (globals.css, "Questions"), each a heading with a button in it that
// shows or hides its answer: the WAI-ARIA accordion pattern. A heading inside a <summary> is
// dropped by some screen readers; a button inside a heading keeps both. The first answer starts
// open. Without JavaScript every answer shows, so nothing is out of reach without it. An answer
// slides and fades open, but only once a question has been used, so nothing moves as the page
// loads; with reduced motion, at once.
import { useId, useState, type ReactNode } from "react";
import { useHydrated } from "./useHydrated";

export interface Question {
  q: string;
  a: ReactNode;
}

export function FaqList({ questions }: { questions: Question[] }) {
  const hydrated = useHydrated();
  const id = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(questions.slice(0, 1).map(({ q }) => q)));
  const [used, setUsed] = useState(false);

  function toggle(q: string) {
    setUsed(true);
    setOpen((now) => {
      const next = new Set(now);
      if (!next.delete(q)) next.add(q);
      return next;
    });
  }

  return (
    <div className={used ? "faq-list faq-moving" : "faq-list"}>
      {questions.map(({ q, a }, index) => {
        const shown = !hydrated || open.has(q);
        const answer = `${id}-answer-${index}`;
        return (
          // Until React starts, an answer that starts shut is marked, and the CSS shuts it when the
          // page has JavaScript (data-js, app/layout.tsx): so it is shut from the first paint and
          // nothing moves when React takes over. Without JavaScript the mark does nothing.
          <div key={q} className="faq-item" data-starts-shut={!hydrated && !open.has(q) ? "" : undefined}>
            <h3 className="faq-question">
              <button type="button" aria-expanded={shown} aria-controls={answer} onClick={() => toggle(q)}>
                {q}
              </button>
            </h3>
            <div id={answer} className="faq-answer" hidden={!shown}>
              <p>{a}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
