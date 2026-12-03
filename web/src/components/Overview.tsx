// The report's overview tab: one plain sentence of what was measured, how many criteria only a
// person can check, four counts as cards, then the charts (Dashboard), how the page was scanned
// and the prompt to give a coding agent. Counts only, never a verdict or a grade (HANDOFF §10).
import { coverageSummary } from "@/lib/coverage";
import { countsFor } from "@/lib/derive";
import { criteriaLine, overviewSentence } from "@/lib/overview";
import type { Report } from "@/lib/report";
import { limitationText, plural } from "@/lib/words";
import { AgentPrompt } from "./AgentPrompt";
import { Dashboard } from "./Dashboard";
import { Card } from "./ui/Card";

export function Overview({ report }: { report: Report }) {
  const counts = countsFor(report);
  const summary = coverageSummary(report.coverage);
  const stats = [
    {
      key: "failed",
      value: counts.failed.total,
      label: "Failed",
      note: "Below the level required",
      pattern: "pattern-1",
    },
    {
      key: "needs-human",
      value: counts.needsHuman.total,
      label: "Needs a human",
      note: "Automation couldn't decide",
      pattern: "pattern-2",
    },
    {
      key: "not-tested",
      value: counts.notTested.total,
      label: "Not tested",
      note: "Skipped, each with a reason",
      pattern: "pattern-3",
    },
    {
      key: "for-a-person",
      value: summary.needPerson,
      label: "Criteria for a person",
      note: "Only a person can test them",
      pattern: "pattern-empty",
    },
  ];
  return (
    <>
      {/* Names the view for screen readers; never focused, as focus on it couldn't be seen
          (TAB_HEADINGS.overview is "At a glance"). */}
      <h2 id="overview-heading" className="visually-hidden">
        Overview
      </h2>
      <p className="overview-sentence" data-testid="overview-sentence">
        {overviewSentence({
          failed: counts.failed.total,
          needsHuman: counts.needsHuman.total,
          notTested: counts.notTested.total,
        })}
      </p>
      <p className="overview-criteria" data-testid="overview-criteria">
        {criteriaLine(summary)}
      </p>
      <ul className="stat-cards" aria-label="Counts">
        {stats.map((stat) => (
          <Card
            as="li"
            key={stat.key}
            className={stat.key === "for-a-person" ? "stat-card stat-card-heavy" : "stat-card"}
            data-key={stat.key}
            data-lift
          >
            <span className="stat-value">{stat.value}</span>{" "}
            <span className="stat-label">
              <span className={`key-sample ${stat.pattern}`} aria-hidden="true" />
              {stat.label}
            </span>{" "}
            <span className="stat-note">{stat.note}</span>
          </Card>
        ))}
      </ul>
      <Dashboard report={report} />
      <Conditions report={report} />
      <AgentPrompt report={report} />
    </>
  );
}

function Conditions({ report }: { report: Report }) {
  const c = report.conditions;
  const notInside = [
    ...report.limitations.map((l) => limitationText(l.kind, l.count)),
    ...(report.axe !== null && report.axe.framesNotChecked > 0
      ? [
          `${plural(report.axe.framesNotChecked, "frame", "frames")} axe-core couldn't reach, so their content wasn't checked against its rules.`,
        ]
      : []),
  ];
  return (
    // A section under its heading, not named: a named section is a landmark, and the overview's
    // cards are found by their headings.
    <Card className="conditions" data-lift>
      <h3>How the page was scanned</h3>
      <dl className="facts">
        <div>
          <dt>Address</dt>
          <dd>
            <span className="url">{report.target.finalUrl}</span>
            {report.target.requestedUrl !== report.target.finalUrl && (
              <>
                {" "}
                (asked for <span className="url">{report.target.requestedUrl}</span>; the browser was redirected)
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>Browser</dt>
          <dd>{c.browser}</dd>
        </div>
        <div>
          <dt>Window size</dt>
          <dd>
            {c.viewportWidth} by {c.viewportHeight} CSS pixels
          </dd>
        </div>
        <div>
          <dt>Colour scheme</dt>
          <dd>
            {c.colorScheme === "dark" ? "Dark" : "Light"} was asked for,{" "}
            {c.colorSchemeTookEffect ? "and the page saw it." : "but the page didn't respond to it."}
          </dd>
        </div>
        <div>
          <dt>Waited for</dt>
          <dd>{c.waitedFor}</dd>
        </div>
        <div>
          <dt>Settling</dt>
          <dd>
            <SettledText settled={c.settled} />
          </dd>
        </div>
        <div>
          <dt>Not looked inside</dt>
          <dd>
            {notInside.length === 0 ? (
              "No frames or shadow roots were found."
            ) : (
              <ul>
                {notInside.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        <div>
          <dt>Other rules</dt>
          <dd>
            {report.axe === null
              ? "axe-core didn't run, so only text contrast was checked."
              : `axe-core ${report.axe.version}, ${plural(report.axe.rulesRun, "rule", "rules")} run.`}
          </dd>
        </div>
        <div>
          <dt>Screenshot</dt>
          <dd>
            {report.evidence === null
              ? "None taken."
              : `${report.evidence.file}, ${report.evidence.width} by ${report.evidence.height} pixels` +
                (report.evidence.clipped ? ". The page was taller, so only its top part was captured." : ".")}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

function SettledText({ settled }: { settled: Report["conditions"]["settled"] }) {
  if (settled === null) {
    return <>Measured straight after loading, without scrolling or waiting for animations.</>;
  }
  const lines = [
    settled.scrollSteps === 0
      ? "The page fitted in the window, so there was nothing to scroll."
      : `Scrolled ${plural(settled.scrollSteps, "screen", "screens")} down and back to the top` +
        (settled.reachedBottom
          ? ", reaching the bottom."
          : ", but stopped before the bottom: reveals further down may not have run."),
  ];
  if (settled.animationsStillRunning > 0) {
    lines.push(
      `${plural(settled.animationsStillRunning, "animation was", "animations were")} still running when measured: text they move or fade may have been measured part-way.`,
    );
  }
  if (settled.endlessAnimationsPaused > 0) {
    lines.push(
      `${plural(settled.endlessAnimationsPaused, "endless animation was", "endless animations were")} paused where it was.`,
    );
  }
  return <>{lines.join(" ")}</>;
}
