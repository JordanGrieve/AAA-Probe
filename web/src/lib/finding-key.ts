// One name for a finding, shared by everything that needs to point at it: the finding-detail
// links (#finding-<key>) and the decisions people record about findings (probe-decisions.json,
// which the GitHub Action also reads, so the engine computes the same key in Java).
//
// key: the rule and the element, "<rule>|<selector>". The rule is the finding's about.rule
// ("text-contrast" for Probe's contrast check, the axe-core rule id otherwise). One element
// fails a rule at most once, so the pair is unique within a page's report, and it stays the
// same between scans as long as the page's structure does.
//
// fingerprint: what the finding measured or saw, so a decision recorded against one version
// of an element can be flagged for a fresh look when the element changes under the same key.
import type { ContrastFinding, HumanReview, RuleFinding } from "./report";

export type AnyFinding = ContrastFinding | HumanReview | RuleFinding;

export const KEY_SEPARATOR = "|";

export function findingKey(finding: AnyFinding): string {
  return finding.about.rule + KEY_SEPARATOR + finding.selector;
}

export function fingerprint(finding: AnyFinding): string {
  if ("html" in finding) {
    return finding.html;
  }
  const ground = "worstGround" in finding ? finding.worstGround : finding.ground;
  return [finding.text, finding.ink, ground].join(KEY_SEPARATOR);
}

/** An HTML id for the finding's detail, safe in a URL fragment: #finding-<encoded key>. */
export function findingAnchor(finding: AnyFinding): string {
  return "finding-" + encodeURIComponent(findingKey(finding));
}
