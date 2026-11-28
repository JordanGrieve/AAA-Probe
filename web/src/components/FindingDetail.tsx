// One finding on its own: the page a developer gets sent. Opened from the list with
// #finding-<key> (lib/finding-key.ts); focus moves to its heading when it opens.
//
// Written for people first: the element in words (with the selector and HTML behind "Show
// code"), colours by name with their values, the page's own text drawn in each colour pair side
// by side with its ratio, and a crop of the screenshot enlarged around the element.
import type { ReactNode, RefObject } from "react";
import { describeElement } from "@/lib/element";
import type { Entry } from "@/lib/findings";
import { keyedTexts } from "@/lib/list-keys";
import { findingMarkdown, findingTitle, githubIssue, type PageContext } from "@/lib/markdown";
import type { Report } from "@/lib/report";
import {
  colourWords,
  contrastProblem,
  criterionLabel,
  formatRatio,
  formatRequired,
  humanLookAt,
  humanReviewReason,
  ownersWords,
  probeLabel,
  ruleFoundHeading,
  ruleHelpLinkText,
  ruleUndecided,
  unavailableFixReason,
} from "@/lib/words";
import { ColourValue, ElementCode, quoted } from "./Bits";
import { CopyButton } from "./CopyButton";
import { shotFor } from "@/lib/crop";
import { Crop } from "./Crop";
import { Swatch } from "./Swatch";
import { StateTag } from "./ui/Tag";
import { Card } from "./ui/Card";
import { Unavailable } from "./ui/Unavailable";

interface Props {
  entry: Entry;
  report: Report;
  imageUrl: string | null;
  /** The reflow check's screenshot, which its findings' boxes are on. */
  reflowImageUrl: string | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /**
   * Controls added after the evidence, such as recording a decision about this finding
   * (FRONTEND-PLAN phase 2b). Rendered as given; this component knows nothing about them.
   */
  actions?: ReactNode;
  /**
   * The way back to the list the finding is in: its address (that list's tab, the row's link
   * as the fragment), the list's name, and what to do first on a click (choose the tab).
   */
  back: { href: string; label: string; onClick?: () => void };
}

const STATE_WORDS: Record<Entry["state"], string> = {
  failed: "Failed",
  "needs-human": "Needs a human: automated checks couldn't decide",
  exempt: "Measured, but not required",
};

export function FindingDetail({ entry, report, imageUrl, reflowImageUrl, headingRef, actions, back }: Props) {
  const item = entry.item;
  const f = item.finding;
  const about = f.about;
  const context: PageContext = {
    url: report.target.finalUrl,
    title: report.target.title,
    scannedAt: report.target.scannedAt,
    notice: report.notice,
  };
  const subject =
    item.kind === "rule" ? `${item.finding.rule} on ${describeElement(item.finding)}` : quoted(item.finding.text);
  const criteria = item.kind === "contrast-review" ? about.criteria : item.finding.criteria;

  return (
    <section className="detail print-hidden" aria-labelledby={entry.anchor} data-key={entry.key}>
      <p>
        <a href={back.href} className="target-link back-link" onClick={back.onClick}>
          <span aria-hidden="true">{"← "}</span>
          Back to {back.label}
        </a>
      </p>
      <div className="detail-columns">
        <div className="detail-main">
          <Card as="div" className="detail-card detail-card-main">
            <StateTag as="p" state={entry.state}>
              {STATE_WORDS[entry.state]} · level {entry.level}
            </StateTag>
            {/* The fragment's target is the heading itself, which can take focus: following the link
                lands on it, rather than the browser dropping focus on a target it can't focus. */}
            <h2 id={entry.anchor} className="detail-heading" ref={headingRef} tabIndex={-1}>
              {findingTitle(item)}
            </h2>
            <p className="detail-summary">{about.summary}</p>
            {/* Where it is, first: in the wide column, so the page around it is drawn large enough to see. */}
            <div className="detail-where">
              <h3>{f.probe === "reflow" ? "Where it is on the page, 320 pixels wide" : "Where it is on the page"}</h3>
              <Crop box={f.box} {...shotFor(f, report, imageUrl, reflowImageUrl)} subject={subject} />
            </div>
            {item.kind === "contrast" && <ContrastEvidence entry={entry} />}
            {item.kind === "contrast-review" && <ReviewEvidence entry={entry} />}
            {item.kind === "rule" && <RuleEvidence entry={entry} />}
            <h3>About this finding</h3>
            <ElementCode facts={f} context={`for ${subject}`} />
            <dl className="facts">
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
                  {criteria.length === 0 ? "No criterion given" : criteria.map(criterionLabel).join(" and ")}; level{" "}
                  {entry.level}
                </dd>
              </div>
              <div>
                <dt>Rule</dt>
                <dd>
                  <code>{about.rule}</code>,{" "}
                  {item.kind === "rule"
                    ? `checked by ${probeLabel(item.finding.probe)}`
                    : "WCAG Checker's contrast check"}
                </dd>
              </div>
            </dl>
          </Card>
        </div>

        <div className="detail-side">
          {/* Decisions slot: a control for recording a decision about this finding goes here. */}
          {actions !== undefined && (
            <Card as="div" className="detail-card detail-actions">
              {actions}
            </Card>
          )}

          <Card as="div" className="detail-card">
            <h3>Share this finding</h3>
            <p>
              Copies the finding as Markdown: the page, the element, what&rsquo;s wrong, the evidence
              {item.kind === "contrast" && item.state === "failed" ? " and the verified fix" : ""}.
            </p>
            <p className="share-buttons">
              <CopyButton text={githubIssue(item, context)} label="Copy as issue" context={subject} />
              <CopyButton text={findingMarkdown(item, context)} label="Copy as Markdown" context={subject} />
            </p>
          </Card>
        </div>
      </div>
    </section>
  );
}

function ContrastEvidence({ entry }: { entry: Entry }) {
  if (entry.item.kind !== "contrast") return null;
  const f = entry.item.finding;
  const subject = quoted(f.text);
  const exempt = entry.state === "exempt";
  return (
    <>
      <p className="evidence-lead">
        {exempt
          ? `Measured at ${formatRatio(f.ratio)}, but WCAG doesn't require contrast here: it is text in a disabled control.`
          : contrastProblem(f)}
      </p>
      {/* The page's own text in each pair of colours, side by side: as it is, then each verified fix. */}
      <div className="swatch-pair swatch-pair-detail">
        <span data-role="now">
          <Swatch
            ink={f.ink}
            ground={f.ground}
            title="Now"
            ratio={formatRatio(f.ratio)}
            text={f.text}
            fontSizePx={f.fontSizePx}
            fontWeight={f.fontWeight}
          />
        </span>
        {!exempt &&
          f.fixes.map((fix) => (
            <span key={fix.level} className="swatch-after" data-role="fix" data-level={fix.level}>
              <span className="swatch-arrow" aria-hidden="true">
                →
              </span>
              <Swatch
                ink={fix.colour}
                ground={f.ground}
                title={`${fix.level} fix`}
                ratio={formatRatio(fix.measuredRatio)}
                text={f.text}
                fontSizePx={f.fontSizePx}
                fontWeight={f.fontWeight}
              />
            </span>
          ))}
      </div>
      <dl className="facts compact">
        <div>
          <dt>Text</dt>
          <dd>{subject}</dd>
        </div>
        <div>
          <dt>Text colour</dt>
          <dd>
            <ColourValue colour={f.ink} />
          </dd>
        </div>
        <div>
          <dt>Background</dt>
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
      {!exempt && (
        <>
          <h3>Fixes</h3>
          {f.fixes.length === 0 && f.unavailableFixes.length === 0 && <p>No fix was computed.</p>}
          {f.fixes.map((fix) => (
            <div key={fix.level} className="group-fix" data-level={fix.level}>
              <p>
                {fix.level}: text {colourWords(fix.colour)} reaches {formatRatio(fix.measuredRatio)}, measured again in
                the page with the colour applied.
              </p>
              <p className="css-line">
                <code>{fix.css}</code>{" "}
                <CopyButton text={fix.css} label="Copy CSS" context={`${fix.level} fix for ${subject}`} />
              </p>
            </div>
          ))}
          {f.unavailableFixes.map((gap) => (
            <Unavailable key={gap.level}>
              No {gap.level} fix shown. {unavailableFixReason(gap.reason)}
            </Unavailable>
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
      <h3>Why automated checks couldn&rsquo;t decide</h3>
      <p>{humanReviewReason(f)}</p>
      <div className="swatch-pair swatch-pair-detail">
        <span data-role="now">
          <Swatch
            ink={f.ink}
            ground={f.worstGround}
            title="At the worst pixel"
            ratio={formatRatio(f.worstRatio)}
            text={f.text}
          />
        </span>
      </div>
      <dl className="facts compact">
        <div>
          <dt>Text</dt>
          <dd>{quoted(f.text)}</dd>
        </div>
        <div>
          <dt>Text colour</dt>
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
      <h3>What a person should look at</h3>
      <p>{humanLookAt(f)}</p>
    </>
  );
}

/** A rule's finding: axe-core's, or one of Probe's keyboard and voice rules, with what it found. */
function RuleEvidence({ entry }: { entry: Entry }) {
  if (entry.item.kind !== "rule") return null;
  const f = entry.item.finding;
  const axe = f.probe === "axe";
  return (
    <>
      <p className="evidence-lead">
        {probeLabel(f.probe)} rule <code>{f.rule}</code>: {f.description}.
        {f.impact !== null ? ` axe-core rates its impact ${f.impact}.` : ""}
        {entry.state === "needs-human" ? ` ${ruleUndecided(f.probe)}` : ""}
      </p>
      {f.messages.length > 0 && (
        <>
          <h3>{ruleFoundHeading(f.probe)}</h3>
          <ul>
            {keyedTexts(f.messages).map(({ key, text }) => (
              <li key={key}>{text}</li>
            ))}
          </ul>
        </>
      )}
      {f.html === "" && <p>{axe ? "axe-core" : "WCAG Checker"} gave no HTML for this element.</p>}
      <p>
        WCAG Checker doesn&rsquo;t compute a fix for this rule.{" "}
        {axe ? "axe-core’s page describes the rule" : "W3C’s page explains the criterion"}: guidance, not a computed
        fix. <a href={f.helpUrl}>{ruleHelpLinkText(f.probe, f.rule)}</a>
      </p>
    </>
  );
}
