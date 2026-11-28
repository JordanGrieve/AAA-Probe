"use client";

// The decisions recorded on a page, as counts beside the overview's (DecisionCounts), and the
// panel that downloads them as probe-decisions.json (DecisionsPanel). Dismissed failures are
// counted separately: they are never taken out of the Failed count or the findings list.
import { useRef, useState } from "react";
import { forgetEdits, pendingCount, removeDecision, useDecisionState } from "@/lib/decision-store";
import { DECISIONS_FILE_NAME, decisionWords, pageDecisions, serialize } from "@/lib/decisions";
import type { Report } from "@/lib/report";
import { plural, pluralWord } from "@/lib/words";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { ConfirmDialog } from "./ui/ConfirmDialog";

export function DecisionCounts({ report }: { report: Report }) {
  const { merged } = useDecisionState();
  const counts = pageDecisions(report, merged);
  return (
    <p className="decision-counts" data-testid="decision-counts">
      Your decisions on this page: of {plural(counts.needsHuman.total, "item", "items")} that need a human,{" "}
      {counts.needsHuman.decided} decided and {counts.needsHuman.open} open.{" "}
      {plural(counts.failed.dismissed, "failure", "failures")} dismissed by your decisions, still counted in Failed and
      listed with your note.
      {counts.stale > 0
        ? ` ${plural(counts.stale, "decision needs", "decisions need")} a fresh look: the element changed.`
        : ""}
    </p>
  );
}

export function DecisionsPanel({ report }: { report: Report }) {
  const current = useDecisionState();
  const counts = pageDecisions(report, current.merged);
  const pending = pendingCount(current);
  const [status, setStatus] = useState("");
  const [confirming, setConfirming] = useState(false);
  // Where focus goes when the button that had it goes (Forget, a Remove): this line stays.
  const statusLine = useRef<HTMLParagraphElement>(null);

  function said(message: string) {
    setStatus(message);
    statusLine.current?.focus();
  }

  function download() {
    const blob = new Blob([serialize(current.merged)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = DECISIONS_FILE_NAME;
    document.body.append(link);
    link.click();
    link.remove();
    // The browser reads the blob after the click returns, so free it a little later.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(
      `Downloaded ${DECISIONS_FILE_NAME} with ${plural(current.merged.length, "decision", "decisions")}. ` +
        "Commit it to the root of your site's repository.",
    );
  }

  function forget() {
    setConfirming(false);
    forgetEdits();
    said("The changes kept in this browser for these pages were forgotten.");
  }

  function remove(page: string, key: string) {
    removeDecision(page, key);
    said(`Removed the decision on ${key}.`);
  }

  return (
    // Not named, so not a landmark: its heading is how it is found, as for the overview's other cards.
    <Card className="decisions-panel screen-only">
      <h3>Your decisions</h3>
      <p>
        Record a decision on any failed or needs-a-human finding from its details (open it from the Failed or Needs a
        human tab), with a note saying why. WCAG Checker doesn&rsquo;t make these decisions or check them: they are
        yours. Download them as <code>{DECISIONS_FILE_NAME}</code> and commit it to your site&rsquo;s repository, so git
        records who decided what and when. A failure marked false positive or not applicable is still listed, with your
        note.
      </p>
      <p>
        {current.file === null
          ? `No decisions file is open. To see and change the decisions already made, open ${DECISIONS_FILE_NAME} with the reports.`
          : `Decisions from ${current.file.name}: ${current.file.decisions.length}.`}{" "}
        {pending === 0
          ? "No changes made in this browser yet."
          : `${plural(pending, "change", "changes")} made in this browser, kept here until you download the file.`}
      </p>
      {current.fileProblem !== null && <p className="problem">{current.fileProblem}</p>}
      {counts.notUsed > 0 && (
        <p>
          {plural(counts.notUsed, "decision", "decisions")} on a failure{" "}
          {pluralWord(counts.notUsed, "changes", "change")} nothing: only false positive or not applicable dismiss a
          failure.
        </p>
      )}
      {counts.noLongerFound.length > 0 && (
        <>
          <h4>No longer found ({counts.noLongerFound.length})</h4>
          <p>
            Decisions for this page that match none of its failed or needs-a-human findings. The element may have been
            fixed, moved or removed. They stay in the file until you remove them.
          </p>
          <ul className="no-longer-found">
            {counts.noLongerFound.map((d) => (
              <li key={d.key}>
                <code>{d.key}</code>: {decisionWords(d.decision)}, {d.date}. {d.note}{" "}
                <Button
                  size="small"
                  aria-label={`Remove the decision on ${d.key}`}
                  onClick={() => remove(d.page, d.key)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="decision-buttons">
        <Button onClick={download}>Download {DECISIONS_FILE_NAME}</Button>
        {pending > 0 && <Button onClick={() => setConfirming(true)}>Forget the changes kept in this browser</Button>}
      </p>
      <p role="status" className="small" ref={statusLine} tabIndex={-1}>
        {status}
      </p>
      <ConfirmDialog
        open={confirming}
        title="Forget the changes kept in this browser?"
        confirmLabel="Forget the changes"
        cancelLabel="Keep the changes"
        onConfirm={forget}
        onCancel={() => setConfirming(false)}
      >
        <p>
          This loses {plural(pending, "change", "changes")} to the decisions on these pages. To keep them, download{" "}
          {DECISIONS_FILE_NAME} first.
        </p>
      </ConfirmDialog>
    </Card>
  );
}
