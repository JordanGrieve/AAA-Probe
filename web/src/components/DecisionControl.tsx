"use client";

// "Your decision" on one finding: what was decided (and whether it still applies), and a form
// to record or change it. Self-contained: give it the page, the finding and which list it is
// in. Decisions are kept in this browser until downloaded (DecisionsPanel), never sent anywhere.
import { type FormEvent, useId, useState } from "react";
import { recordDecision, removeDecision, useDecisionState } from "@/lib/decision-store";
import {
  CHOICES,
  type DecisionKind,
  type DecisionStatus,
  decisionWords,
  type FindingState,
  makeDecision,
  statusFor,
  today,
} from "@/lib/decisions";
import { type AnyFinding, findingKey, fingerprint } from "@/lib/finding-key";

interface Props {
  /** The page as it was scanned: the report's target.requestedUrl. */
  page: string;
  finding: AnyFinding;
  state: FindingState;
}

export function DecisionControl({ page, finding, state }: Props) {
  const { merged } = useDecisionState();
  const status = statusFor(merged, page, finding, state);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<DecisionKind | null>(null);
  const [note, setNote] = useState("");
  const [by, setBy] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState("");

  function onToggle(isOpen: boolean) {
    setOpen(isOpen);
    if (isOpen) {
      // Start from the decision already made, if any, so changing it is a small edit.
      const offered = CHOICES[state].some((c) => c.value === status?.decision.decision);
      setChoice(offered && status !== null ? status.decision.decision : null);
      setNote(status?.decision.note ?? "");
      setBy(status?.decision.by ?? "");
      setProblem(null);
      setSaved("");
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (choice === null) {
      setProblem("Choose a decision.");
      return;
    }
    const made = makeDecision({ page, finding, decision: choice, note, by, date: today() });
    if (typeof made === "string") {
      setProblem(made);
      return;
    }
    recordDecision(made);
    setProblem(null);
    setSaved("Saved in this browser. Download the decisions file to keep it.");
  }

  function onRemove() {
    removeDecision(page, findingKey(finding));
    setSaved("Decision removed.");
  }

  return (
    <div className="decision" data-decision-key={findingKey(finding)} data-testid="decision-control">
      <h3>Your decision</h3>
      <DecisionLine status={status} state={state} now={fingerprint(finding)} />
      {/* The form is a control: never printed. The decision line above is, with its note. */}
      <details className="decision-form screen-only" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
        <summary>{status === null ? "Record a decision" : "Change your decision"}</summary>
        <form onSubmit={onSubmit} noValidate>
          <fieldset>
            <legend>Decision</legend>
            {CHOICES[state].map((c) => (
              <div key={c.value} className="choice">
                <input
                  type="radio"
                  id={`${id}-${c.value}`}
                  name={`${id}-decision`}
                  value={c.value}
                  checked={choice === c.value}
                  onChange={() => setChoice(c.value)}
                />
                <label htmlFor={`${id}-${c.value}`}>{c.label}</label>
              </div>
            ))}
          </fieldset>
          <div className="field">
            <label htmlFor={`${id}-note`}>Note (required): why, what you checked and what you saw</label>
            <textarea
              id={`${id}-note`}
              value={note}
              required
              aria-invalid={problem !== null && note.trim() === "" ? true : undefined}
              aria-describedby={problem !== null ? `${id}-problem` : undefined}
              rows={3}
              onChange={(e) => setNote(e.currentTarget.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-by`}>Your name (optional)</label>
            <input
              id={`${id}-by`}
              type="text"
              value={by}
              autoComplete="name"
              onChange={(e) => setBy(e.currentTarget.value)}
            />
          </div>
          {problem !== null && (
            <p id={`${id}-problem`} className="problem" role="alert">
              {problem}
            </p>
          )}
          <p className="decision-buttons">
            <button type="submit" className="button">
              Save decision
            </button>
            {status !== null && (
              <button type="button" className="button" onClick={onRemove}>
                Remove decision
              </button>
            )}
          </p>
          <p role="status" className="small">
            {saved}
          </p>
        </form>
      </details>
    </div>
  );
}

/**
 * A finding's decision, read only, for a row in the findings list: nothing when none was
 * recorded. It prints, so a client's PDF shows each dismissal with its note. The control to
 * change it is in the finding's detail.
 */
export function DecisionStatus({ page, finding, state }: Props) {
  const { merged } = useDecisionState();
  const status = statusFor(merged, page, finding, state);
  if (status === null) {
    return null;
  }
  return (
    <div className="decision" data-decision-key={findingKey(finding)} data-testid="decision-status">
      <DecisionLine status={status} state={state} now={fingerprint(finding)} />
    </div>
  );
}

function DecisionLine({ status, state, now }: { status: DecisionStatus | null; state: FindingState; now: string }) {
  if (status === null) {
    return <p className="decision-line">Your decision: none recorded.</p>;
  }
  const d = status.decision;
  const who = d.by === undefined ? d.date : `${d.by}, ${d.date}`;
  if (!status.current) {
    return (
      <div className="decision-line recheck">
        <p>
          <strong>Re-check: this element changed since the decision.</strong> Your decision ({decisionWords(d.decision)}
          , {who}) isn&rsquo;t applied until you look again and record it anew.
        </p>
        <p>
          Recorded against <code>{d.fingerprint}</code>, now <code>{now}</code>.
        </p>
        <p>Note: {d.note}</p>
      </div>
    );
  }
  let lead: string;
  if (state === "needs-human") {
    lead = `Your decision: ${decisionWords(d.decision)}.`;
  } else if (status.used) {
    lead = `Dismissed by your decision: ${decisionWords(d.decision)}. It stays listed here, with your note.`;
  } else {
    lead = `Your decision (${decisionWords(d.decision)}) changes nothing here: only false positive or not applicable dismiss a failure.`;
  }
  return (
    <div className="decision-line">
      <p>
        <strong>{lead}</strong> ({who})
      </p>
      <p>Note: {d.note}</p>
    </div>
  );
}
