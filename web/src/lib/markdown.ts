// One finding as Markdown, to paste into a GitHub issue, a ticket or a document. Pure, and
// tested in tests/unit/markdown.test.ts.
//
// Everything that came from the scanned page (its text, selectors, markup, URL, title) is
// untrusted: it is escaped, or put in a code span or block whose fence is longer than any run
// of backticks inside it, so it can't add formatting, links, images, @mentions or #references.
import type { DetailFinding } from "./findings";
import { findingLevel } from "./findings";
import {
  criterionLabel,
  colourCode,
  formatRatio,
  formatRequired,
  formatScanDate,
  humanLookAt,
  humanReviewReason,
  ownersWords,
  probeLabel,
  ruleFoundHeading,
  ruleUndecided,
  unavailableFixReason,
} from "./words";

/** The page the finding is on: from the report's target, notice and scan time. */
export interface PageContext {
  url: string;
  title: string;
  scannedAt: string;
  /** The report's own notice (what an automated scan can and can't show). */
  notice: string;
}

/**
 * Plain text, safe inline in Markdown. Line breaks become spaces (a finding's text is one
 * line), and every character Markdown or GitHub gives a meaning to mid-line is backslash-escaped:
 * emphasis, code, links and images, HTML and entities, tables, strikethrough, @mentions, #123
 * references, :emoji: and $maths$.
 */
export function escapeInline(text: string): string {
  return text.replace(/[\r\n\t]+/g, " ").replace(/[\\`*_[\](){}<>|~&@#!:$]/g, (c) => `\\${c}`);
}

/** Text in a code span, shown exactly as it is. */
export function codeSpan(text: string): string {
  const flat = text.replace(/[\r\n]+/g, " ");
  const longest = Math.max(0, ...(flat.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  // A space inside each end, which Markdown removes, so text starting or ending with ` (or a
  // space) keeps it.
  const pad = flat === "" || /^[` ]|[` ]$/.test(flat) ? " " : "";
  return `${fence}${pad}${flat}${pad}${fence}`;
}

/** Text in a fenced code block, shown exactly as it is. */
export function codeBlock(text: string, language = ""): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  const body = text.endsWith("\n") ? text : `${text}\n`;
  return `${fence}${language}\n${body}${fence}`;
}

/** A web address as a link when it is a plain http(s) URL, otherwise as code. */
export function urlText(url: string): string {
  return /^https?:\/\/[^\s<>`\\]+$/.test(url) ? `<${url}>` : codeSpan(url);
}

function quoted(text: string): string {
  return text.trim() === "" ? "(no text)" : `“${escapeInline(text.trim())}”`;
}

function stateWords(item: DetailFinding): string {
  switch (item.state) {
    case "failed":
      return "Failed";
    case "needs-human":
      return "Needs a human: automated checks couldn't decide";
    case "exempt":
      return "Measured, but not required";
  }
}

/** A one-line title, in plain text (GitHub doesn't render Markdown in issue titles). */
export function findingTitle(item: DetailFinding): string {
  switch (item.kind) {
    case "contrast": {
      const f = item.finding;
      const text = f.text.trim() === "" ? "(no text)" : `“${flat(f.text.trim())}”`;
      return item.state === "exempt"
        ? `Low contrast in a disabled control (not required): ${text}`
        : `Text contrast ${formatRatio(f.ratio)}, below ${formatRequired(f.criteria.includes("1.4.3") ? f.requiredAa : f.requiredAaa)}: ${text}`;
    }
    case "contrast-review": {
      const f = item.finding;
      const text = f.text.trim() === "" ? "(no text)" : `“${flat(f.text.trim())}”`;
      return `Check text contrast by eye: ${text}`;
    }
    case "rule":
      return `${item.finding.description}: ${flat(item.finding.selector)}`;
  }
}

function flat(text: string): string {
  return text.replace(/[\r\n\t]+/g, " ");
}

function criteriaWords(item: DetailFinding): string {
  const criteria =
    item.kind === "rule"
      ? item.finding.criteria
      : item.kind === "contrast"
        ? item.finding.criteria
        : item.finding.about.criteria;
  const list = criteria.length === 0 ? "none given" : criteria.map(criterionLabel).join(" and ");
  return `${list}; level ${findingLevel(item)}`;
}

/** The facts: what the element is and what was measured or found. */
function evidenceLines(item: DetailFinding): string[] {
  switch (item.kind) {
    case "contrast": {
      const f = item.finding;
      return [
        `- **Text:** ${quoted(f.text)}`,
        `- **Text colour:** ${codeSpan(colourCode(f.ink))}`,
        `- **Background (worst pixel):** ${codeSpan(f.ground)}`,
        `- **Contrast:** ${formatRatio(f.ratio)}; required ${formatRequired(f.requiredAa)} (AA), ${formatRequired(f.requiredAaa)} (AAA)`,
        `- **Text size:** ${f.fontSizePx}px, weight ${f.fontWeight}${f.largeText ? " (large text)" : ""}`,
        "",
        "Ground measured from pixels behind the text. Fix re-measured before showing.",
      ];
    }
    case "contrast-review": {
      const f = item.finding;
      return [
        `- **Text:** ${quoted(f.text)}`,
        `- **Text colour:** ${codeSpan(colourCode(f.ink))}`,
        `- **Background (worst pixel):** ${codeSpan(f.worstGround)}`,
        `- **Contrast:** ${formatRatio(f.worstRatio)} at the worst pixel, ${formatRatio(f.bestRatio)} at the best; required ${formatRequired(f.requiredAa)} (AA), ${formatRequired(f.requiredAaa)} (AAA)`,
      ];
    }
    case "rule": {
      const f = item.finding;
      const lines = [
        `- **${probeLabel(f.probe)} rule:** ${codeSpan(f.rule)} (${escapeInline(f.description)})${f.impact === null ? "" : `, impact ${f.impact}`}`,
      ];
      if (f.messages.length > 0) {
        lines.push("", `${ruleFoundHeading(f.probe)}:`, "", ...f.messages.map((m) => `- ${escapeInline(m)}`));
      }
      if (f.html !== "") {
        lines.push("", "The element's HTML:", "", codeBlock(f.html, "html"));
      }
      return lines;
    }
  }
}

/** The fix, if Probe computed one; for the rest, what a person should do or where to read more. */
function fixLines(item: DetailFinding): string[] {
  switch (item.kind) {
    case "contrast": {
      const f = item.finding;
      if (item.state === "exempt") {
        return ["WCAG doesn't require contrast here: it is text in a disabled control. No fix is needed."];
      }
      const lines: string[] = [];
      if (f.fixes.length > 0) {
        lines.push("Each colour was applied in the page and measured again:", "");
        for (const fix of f.fixes) {
          lines.push(`- ${fix.level}: ${codeSpan(fix.css)} reaches ${formatRatio(fix.measuredRatio)}`);
        }
      }
      for (const gap of f.unavailableFixes) {
        lines.push(...(lines.length > 0 ? [""] : []), `No ${gap.level} fix shown. ${unavailableFixReason(gap.reason)}`);
      }
      return lines.length > 0 ? lines : ["No fix was computed."];
    }
    case "contrast-review":
      return [
        `**Why automated checks couldn't decide:** ${humanReviewReason(item.finding)}`,
        "",
        `**What a person should look at:** ${humanLookAt(item.finding)}`,
      ];
    case "rule": {
      const f = item.finding;
      const source = f.probe === "axe" ? "axe-core's page describes the rule" : "W3C's page explains the criterion";
      const lines = [
        `WCAG Checker doesn't compute a fix for this rule. ${source} (guidance, not a computed fix): ${urlText(f.helpUrl)}`,
      ];
      if (item.state === "needs-human") {
        lines.unshift(ruleUndecided(f.probe).replace(/’/g, "'"), "");
      }
      return lines;
    }
  }
}

function factLines(item: DetailFinding, page: PageContext | null): string[] {
  const about = item.finding.about;
  return [
    ...(page === null ? [] : [`- **Page:** ${urlText(page.url)}`, `- **Scanned:** ${formatScanDate(page.scannedAt)}`]),
    `- **Element:** ${codeSpan(item.finding.selector)}`,
    `- **State:** ${stateWords(item)}`,
    `- **WCAG:** ${criteriaWords(item)}`,
    `- **Who usually fixes it:** ${ownersWords(about.owners)}`,
    `- **Who it affects:** ${escapeInline(about.affects)}`,
  ];
}

/** The finding as a Markdown section, for a document or a ticket. */
export function findingMarkdown(item: DetailFinding, page: PageContext): string {
  return findingSection(item, page, escapeInline(findingTitle(item)));
}

/**
 * The finding as one of a numbered list from one page (lib/agent-prompt.ts), without the page
 * and scan date, which the list states once.
 */
export function numberedFindingMarkdown(item: DetailFinding, number: number): string {
  return findingSection(item, null, `${number}. ${escapeInline(findingTitle(item))}`);
}

function findingSection(item: DetailFinding, page: PageContext | null, heading: string): string {
  const lines = [
    `### ${heading}`,
    "",
    ...factLines(item, page),
    "",
    `**What's wrong:** ${escapeInline(item.finding.about.summary)}`,
    "",
    "**Evidence:**",
    "",
    ...evidenceLines(item),
    "",
    item.kind === "contrast" && item.state !== "exempt" ? "**Fix:**" : "**What to do:**",
    "",
    ...fixLines(item),
  ];
  return `${lines.join("\n")}\n`;
}

/** The finding as a GitHub issue: a title line, then the body. */
export function githubIssue(item: DetailFinding, page: PageContext): string {
  const lines = [
    `# ${escapeInline(findingTitle(item))}`,
    "",
    `Found by WCAG Checker on ${escapeInline(page.title.trim() === "" ? "the page" : page.title.trim())}.`,
    "",
    ...factLines(item, page),
    "",
    "## What's wrong",
    "",
    escapeInline(item.finding.about.summary),
    "",
    "## Evidence",
    "",
    ...evidenceLines(item),
    "",
    item.kind === "contrast" && item.state !== "exempt" ? "## Fix" : "## What to do",
    "",
    ...fixLines(item),
    "",
    "---",
    "",
    `_${escapeInline(page.notice)}_`,
  ];
  return `${lines.join("\n")}\n`;
}
