// One finding on its own: the page a developer gets sent. Opened from the list with
// #finding-<key> (lib/finding-key.ts); focus moves to its heading when it opens.
import type { ReactNode, RefObject } from "react";
import type { Entry } from "@/lib/findings";
import { findingMarkdown, findingTitle, githubIssue, type PageContext } from "@/lib/markdown";
import type { Report } from "@/lib/report";
import {
  contrastProblem,
  criterionLabel,
  formatRatio,
  formatRequired,
  humanLookAt,
  humanReviewReason,
  ownersWords,
  unavailableFixReason,
} from "@/lib/words";
import { ColourValue, Selector, quoted } from "./Bits";
import { CopyButton } from "./CopyButton";
import { Crop } from "./Crop";
import { rowLinkId } from "./Findings";
import { Swatch } from "./Swatch";

interface Props {
  entry: Entry;
  report: Report;
  imageUrl: string | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /**
   * Controls added after the evidence, such as recording a decision about this finding
   * (FRONTEND-PLAN phase 2b). Rendered as given; this component knows nothing about them.
   */
  actions?: ReactNode;
}

const STATE_WORDS: Record<Entry["state"], string> = {
  failed: "Failed",
  "needs-human": "Needs a human: automated checks couldn't decide",
  exempt: "Measured, but not required",
};

export function FindingDetail({ entry, report, imageUrl, headingRef, actions }: Props) {
  const item = entry.item;
  const f = item.finding;
  const about = f.about;
  const context: PageContext = {
    url: report.target.finalUrl,
    title: report.target.title,
    scannedAt: report.target.scannedAt,
    notice: report.notice,
  };
  const subject = item.kind === "axe" ? `${item.finding.rule} on ${item.finding.selector}` : quoted(item.finding.text);
  const criteria = item.kind === "contrast-review" ? about.criteria : item.finding.criteria;

  return (
    <section className="detail print-hidden" aria-labelledby={entry.anchor} data-key={entry.key}>
      <p>
        <a href={`#${rowLinkId(entry.anchor)}`} className="back-link">
          Back to the findings list
        </a>
      </p>
      {/* The fragment's target is the heading itself, which can take focus: following the link
          lands on it, rather than the browser dropping focus on a target it can't focus. */}
      <h3 id={entry.anchor} className="detail-heading" ref={headingRef} tabIndex={-1}>
        {findingTitle(item)}
      </h3>

      <dl className="facts">
        <div>
          <dt>State</dt>
          <dd>{STATE_WORDS[entry.state]}</dd>
        </div>
        <div>
          <dt>What&rsquo;s wrong</dt>
          <dd>{about.summary}</dd>
        </div>
        <div>
          <dt>Who it affects</dt>
          <dd>{about.affects.charAt(0).toUpperCase() + about.affects.slice(1)}</dd>
        </div>
        <div>
          <dt>Usually fixed by</dt>
          <dd>{ownersWords(about.owners)}</dd>
        </div>
        <div>
          <dt>WCAG</dt>
          <dd>
            {criteria.length === 0 ? "No criterion given" : criteria.map(criterionLabel).join(" and ")}; level {entry.level}
          </dd>
        </div>
        <div>
          <dt>Rule</dt>
          <dd>
            <code>{about.rule}</code>, {item.kind === "axe" ? "checked by axe-core" : "Probe's contrast check"}
          </dd>
        </div>
      </dl>
      <Selector selector={f.selector} context={`for ${subject}`} />

      <h4>Evidence</h4>
      {item.kind === "contrast" && <ContrastEvidence entry={entry} />}
      {item.kind === "contrast-review" && <ReviewEvidence entry={entry} />}
      {item.kind === "axe" && <AxeEvidence entry={entry} />}
      <Crop box={f.box} evidence={report.evidence} imageUrl={imageUrl} subject={subject} />

      {/* Decisions slot: a control for recording a decision about this finding goes here. */}
      {actions !== undefined && <div className="detail-actions">{actions}</div>}

      <h4>Share this finding</h4>
      <p>
        Copies the finding as Markdown: the page, the element, what&rsquo;s wrong, the evidence
        {item.kind === "contrast" && item.state === "failed" ? " and the verified fix" : ""}.
      </p>
      <p className="share-buttons">
        <CopyButton text={githubIssue(item, context)} label="Copy as GitHub issue" context={subject} />
        <CopyButton text={findingMarkdown(item, context)} label="Copy as Markdown" context={subject} />
      </p>
    </section>
  );
}

function ContrastEvidence({ entry }: { entry: Entry }) {
  if (entry.item.kind !== "contrast") return null;
  const f = entry.item.finding;
  const subject = quoted(f.text);
  return (
    <>
      <p>
        {entry.state === "exempt"
          ? `Measured at ${formatRatio(f.ratio)}, but WCAG doesn't require contrast here: it is text in a disabled control.`
          : contrastProblem(f)}
      </p>
      <dl className="facts compact">
        <div>
          <dt>Text</dt>
          <dd>{subject}</dd>
        </div>
        <div>
          <dt>Text colour (ink)</dt>
          <dd>
            <ColourValue colour={f.ink} />
          </dd>
        </div>
        <div>
          <dt>Background (ground)</dt>
          <dd>
            <ColourValue colour={f.ground} />, the worst pixel behind the text
          </dd>
        </div>
        <div>
          <dt>Contrast</dt>
          <dd>{formatRatio(f.ratio)}</dd>
        </div>
        <div>
          <dt>Required</dt>
          <dd>
            {formatRequired(f.requiredAa)} for AA (1.4.3), {formatRequired(f.requiredAaa)} for AAA (1.4.6)
          </dd>
        </div>
        <div>
          <dt>Text size</dt>
          <dd>
            {f.fontSizePx}px, weight {f.fontWeight}
            {f.largeText ? " (large text, so lower ratios apply)" : ""}
          </dd>
        </div>
      </dl>
      <p className="method-note">Ground measured from pixels behind the text. Fix re-measured before showing.</p>
      <div className="swatch-row" data-role="now">
        <Swatch ink={f.ink} ground={f.ground} label={`Now: ${f.ink} on ${f.ground}: ${formatRatio(f.ratio)}`} />
      </div>
      {entry.state !== "exempt" && (
        <>
          <h4>Fixes</h4>
          {f.fixes.length === 0 && f.unavailableFixes.length === 0 && <p>No fix was computed.</p>}
          {f.fixes.map((fix) => (
            <div key={fix.level} className="group-fix" data-level={fix.level}>
              <div className="swatch-row" data-role="fix">
                <Swatch ink={fix.colour} ground={f.ground} label={`${fix.level} fix: ${fix.colour} on ${f.ground}`} />
              </div>
              <p>
                {fix.level}: <code>{fix.css}</code> reaches {formatRatio(fix.measuredRatio)}, measured again in the page with
                the colour applied. <CopyButton text={fix.css} label="Copy CSS" context={`${fix.level} fix for ${subject}`} />
              </p>
            </div>
          ))}
          {f.unavailableFixes.map((gap) => (
            <p key={gap.level} className="unavailable">
              No {gap.level} fix shown. {unavailableFixReason(gap.reason)}
            </p>
          ))}
        </>
      )}
    </>
  );
}

function ReviewEvidence({ entry }: { entry: Entry }) {
  if (entry.item.kind !== "contrast-review") return null;
  const f = entry.item.finding;
  return (
    <>
      <h5>Why automated checks couldn&rsquo;t decide</h5>
      <p>{humanReviewReason(f)}</p>
      <dl className="facts compact">
        <div>
          <dt>Text</dt>
          <dd>{quoted(f.text)}</dd>
        </div>
        <div>
          <dt>Text colour (ink)</dt>
          <dd>
            <ColourValue colour={f.ink} />
          </dd>
        </div>
        <div>
          <dt>Worst background pixel</dt>
          <dd>
            <ColourValue colour={f.worstGround} />
          </dd>
        </div>
        <div>
          <dt>Worst contrast</dt>
          <dd>{formatRatio(f.worstRatio)}</dd>
        </div>
        <div>
          <dt>Best contrast</dt>
          <dd>{formatRatio(f.bestRatio)}</dd>
        </div>
        <div>
          <dt>Required</dt>
          <dd>
            {formatRequired(f.requiredAa)} for AA (1.4.3), {formatRequired(f.requiredAaa)} for AAA (1.4.6)
          </dd>
        </div>
      </dl>
      <p className="method-note">Ground measured from pixels behind the text.</p>
      <div className="swatch-row" data-role="now">
        <Swatch
          ink={f.ink}
          ground={f.worstGround}
          label={`Worst: ${f.ink} on ${f.worstGround}: ${formatRatio(f.worstRatio)}`}
        />
      </div>
      <h5>What a person should look at</h5>
      <p>{humanLookAt(f)}</p>
    </>
  );
}

function AxeEvidence({ entry }: { entry: Entry }) {
  if (entry.item.kind !== "axe") return null;
  const f = entry.item.finding;
  return (
    <>
      <p>
        axe-core rule <code>{f.rule}</code>: {f.description}.
        {f.impact !== null ? ` axe-core rates its impact ${f.impact}.` : ""}
        {entry.state === "needs-human" ? " axe-core couldn't decide this one, so a person needs to check it." : ""}
      </p>
      {f.messages.length > 0 && (
        <>
          <h5>What axe-core found</h5>
          <ul>
            {f.messages.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </>
      )}
      <h5>The element&rsquo;s HTML</h5>
      {f.html === "" ? <p>axe-core gave no HTML for this element.</p> : <pre className="code-block">{f.html}</pre>}
      <p>
        Probe doesn&rsquo;t compute a fix for this rule. axe-core&rsquo;s page describes the rule: guidance, not a computed
        fix. <a href={f.helpUrl}>axe-core&rsquo;s page about {f.rule} (on Deque&rsquo;s site)</a>
      </p>
    </>
  );
}
