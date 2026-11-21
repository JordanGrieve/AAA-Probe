// Every finding, in three sections of equal weight: Failed, Needs a human, Not tested (plus the
// exempt text, measured but not required). Contrast first, then axe-core, in report order.
// Tabs, filters and a detail view come in M5.
import { findingId } from "@/lib/derive";
import type { ContrastFinding, HumanReview, NotTested, Report, RuleFinding } from "@/lib/report";
import type { ViewPage } from "@/lib/view-page";
import {
  contrastProblem,
  criterionLabel,
  describeColour,
  formatRatio,
  formatRequired,
  humanReviewReason,
  notTestedReason,
  unavailableFixReason,
} from "@/lib/words";
import { CopyButton } from "./CopyButton";
import { Crop } from "./Crop";
import { DecisionControl } from "./DecisionControl";

interface Props {
  report: Report;
  page: ViewPage;
}

export function Findings({ report, page }: Props) {
  const axeFailed = report.axe?.failed ?? [];
  const axeHuman = report.axe?.needsHuman ?? [];
  const evidence = { evidence: report.evidence, imageUrl: page.imageUrl };
  const url = report.target.requestedUrl;
  return (
    <section aria-labelledby="findings-heading">
      <h3 id="findings-heading">Findings</h3>
      {page.screenshotProblem !== null && <p className="problem">{page.screenshotProblem}</p>}

      <FindingSection id="failed" title="Failed" count={report.failed.length + axeFailed.length}>
        {report.failed.map((f, i) => (
          <ContrastItem
            key={`c${i}`}
            id={findingId("failed", i)}
            finding={f}
            {...evidence}
            actions={<DecisionControl page={url} finding={f} state="failed" />}
          />
        ))}
        {axeFailed.map((f, i) => (
          <AxeItem
            key={`a${i}`}
            id={findingId("axe-failed", i)}
            finding={f}
            undecided={false}
            {...evidence}
            actions={<DecisionControl page={url} finding={f} state="failed" />}
          />
        ))}
      </FindingSection>

      <FindingSection id="needs-human" title="Needs a human" count={report.needsHuman.length + axeHuman.length}>
        {report.needsHuman.map((f, i) => (
          <HumanItem
            key={`c${i}`}
            id={findingId("needs-human", i)}
            item={f}
            {...evidence}
            actions={<DecisionControl page={url} finding={f} state="needs-human" />}
          />
        ))}
        {axeHuman.map((f, i) => (
          <AxeItem
            key={`a${i}`}
            id={findingId("axe-needs-human", i)}
            finding={f}
            undecided
            {...evidence}
            actions={<DecisionControl page={url} finding={f} state="needs-human" />}
          />
        ))}
      </FindingSection>

      <FindingSection id="not-tested" title="Not tested" count={report.notTested.length}>
        {report.notTested.map((f, i) => (
          <NotTestedItem key={i} id={findingId("not-tested", i)} item={f} />
        ))}
      </FindingSection>

      {report.exempt.length > 0 && (
        <FindingSection id="exempt" title="Measured, but not required" count={report.exempt.length}>
          {report.exempt.map((f, i) => (
            <ContrastItem key={i} id={findingId("exempt", i)} finding={f} {...evidence} />
          ))}
        </FindingSection>
      )}
    </section>
  );
}

function FindingSection({ id, title, count, children }: { id: string; title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="finding-section" aria-labelledby={`${id}-heading`} data-section={id}>
      <h4 id={`${id}-heading`}>
        {title} ({count})
      </h4>
      {count === 0 ? <p>None.</p> : <ol className="findings">{children}</ol>}
    </section>
  );
}

interface EvidenceProps {
  evidence: Report["evidence"];
  imageUrl: string | null;
  /** Controls shown at the end of the finding, such as the decision control. */
  actions?: React.ReactNode;
}

function quoted(text: string): string {
  return text.trim() === "" ? "(no text)" : `“${text}”`;
}

function ColourValue({ colour }: { colour: string }) {
  return (
    <>
      <span className="chip" style={{ background: colour }} aria-hidden="true" /> {describeColour(colour)}
    </>
  );
}

function Selector({ selector, context }: { selector: string; context: string }) {
  return (
    <p className="selector-line">
      Selector: <code className="selector">{selector}</code>{" "}
      <CopyButton text={selector} label="Copy selector" context={context} />
    </p>
  );
}

function ContrastItem({ id, finding, evidence, imageUrl, actions }: { id: string; finding: ContrastFinding } & EvidenceProps) {
  const subject = quoted(finding.text);
  return (
    <li id={id} className="finding">
      <h5>{subject}</h5>
      <p>
        {finding.exemption === "inactive-control"
          ? `Measured at ${formatRatio(finding.ratio)}, but WCAG doesn't require contrast here: it is text in a disabled control.`
          : contrastProblem(finding)}
      </p>
      <dl className="facts compact">
        <div>
          <dt>Text colour</dt>
          <dd>
            <ColourValue colour={finding.ink} />
          </dd>
        </div>
        <div>
          <dt>Background (worst pixel)</dt>
          <dd>
            <ColourValue colour={finding.ground} />
          </dd>
        </div>
        <div>
          <dt>Contrast</dt>
          <dd>
            {formatRatio(finding.ratio)}; required {formatRequired(finding.requiredAa)} (AA),{" "}
            {formatRequired(finding.requiredAaa)} (AAA)
          </dd>
        </div>
        <div>
          <dt>Text size</dt>
          <dd>
            {finding.fontSizePx}px, weight {finding.fontWeight}
            {finding.largeText ? " (large text)" : ""}
          </dd>
        </div>
        <div>
          <dt>WCAG</dt>
          <dd>{finding.criteria.map(criterionLabel).join(" and ")}</dd>
        </div>
      </dl>
      {finding.fixes.length > 0 && (
        <>
          <p>Fixes, each measured again in the page with the colour applied:</p>
          <ul className="fixes">
            {finding.fixes.map((fix) => (
              <li key={fix.level}>
                {fix.level}: <code>{fix.css}</code> reaches {formatRatio(fix.measuredRatio)}.{" "}
                <CopyButton text={fix.css} label="Copy CSS" context={`${fix.level} fix for ${subject}`} />
              </li>
            ))}
          </ul>
        </>
      )}
      {finding.unavailableFixes.map((gap) => (
        <p key={gap.level} className="unavailable">
          No {gap.level} fix shown. {unavailableFixReason(gap.reason)}
        </p>
      ))}
      <Selector selector={finding.selector} context={`for ${subject}`} />
      <Crop box={finding.box} evidence={evidence} imageUrl={imageUrl} subject={subject} />
      {actions}
    </li>
  );
}

function HumanItem({ id, item, evidence, imageUrl, actions }: { id: string; item: HumanReview } & EvidenceProps) {
  const subject = quoted(item.text);
  return (
    <li id={id} className="finding">
      <h5>{subject}</h5>
      <p>{humanReviewReason(item)}</p>
      <dl className="facts compact">
        <div>
          <dt>Text colour</dt>
          <dd>
            <ColourValue colour={item.ink} />
          </dd>
        </div>
        <div>
          <dt>Background (worst pixel)</dt>
          <dd>
            <ColourValue colour={item.worstGround} />
          </dd>
        </div>
        <div>
          <dt>Contrast</dt>
          <dd>
            {formatRatio(item.worstRatio)} at the worst pixel, {formatRatio(item.bestRatio)} at the best; required{" "}
            {formatRequired(item.requiredAa)} (AA), {formatRequired(item.requiredAaa)} (AAA)
          </dd>
        </div>
      </dl>
      <Selector selector={item.selector} context={`for ${subject}`} />
      <Crop box={item.box} evidence={evidence} imageUrl={imageUrl} subject={subject} />
      {actions}
    </li>
  );
}

function AxeItem({
  id,
  finding,
  undecided,
  evidence,
  imageUrl,
  actions,
}: { id: string; finding: RuleFinding; undecided: boolean } & EvidenceProps) {
  const subject = `the element ${finding.selector}`;
  return (
    <li id={id} className="finding">
      <h5>{finding.description}</h5>
      <p>
        axe-core rule <code>{finding.rule}</code>, level {finding.level}
        {finding.criteria.length > 0 ? `, WCAG ${finding.criteria.join(" and ")}` : ""}
        {finding.impact !== null ? `. axe-core rates its impact ${finding.impact}.` : "."}
        {undecided ? " axe-core couldn't decide this one, so a person needs to check it." : ""}
      </p>
      {finding.messages.length > 0 && (
        <>
          <p>What axe-core found:</p>
          <ul>
            {finding.messages.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </>
      )}
      {finding.html !== "" && <pre className="code-block">{finding.html}</pre>}
      <Selector selector={finding.selector} context={`for ${finding.rule} on ${finding.selector}`} />
      <p>
        <a href={finding.helpUrl}>axe-core&rsquo;s page about {finding.rule} (on Deque&rsquo;s site)</a>
      </p>
      <Crop box={finding.box} evidence={evidence} imageUrl={imageUrl} subject={subject} />
      {actions}
    </li>
  );
}

function NotTestedItem({ id, item }: { id: string; item: NotTested }) {
  const subject = quoted(item.text);
  return (
    <li id={id} className="finding">
      <h5>{subject}</h5>
      <p>{notTestedReason(item.reason)}</p>
      <Selector selector={item.selector} context={`for ${subject}`} />
    </li>
  );
}
