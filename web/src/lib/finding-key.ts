// One name for a finding, shared by everything that needs to point at it: the finding-detail
// links (#finding-<key>) and the findings list's rows.
//
// key: the rule and the element, "<rule>|<selector>". The rule is the finding's about.rule
// ("text-contrast" for Probe's contrast check, the axe-core rule id otherwise). One element
// fails a rule at most once, so the pair is unique within a page's report, and it stays the
// same between scans as long as the page's structure does.
import type { ContrastFinding, HumanReview, RuleFinding } from "./report";

export type AnyFinding = ContrastFinding | HumanReview | RuleFinding;

export const KEY_SEPARATOR = "|";

export function findingKey(finding: AnyFinding): string {
  return finding.about.rule + KEY_SEPARATOR + finding.selector;
}

/** An HTML id for the finding's detail, safe in a URL fragment: #finding-<encoded key>. */
export function findingAnchor(finding: AnyFinding): string {
  return "finding-" + encodeURIComponent(findingKey(finding));
}
