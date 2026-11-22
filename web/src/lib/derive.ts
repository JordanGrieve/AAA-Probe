// What the overview shows, worked out from a report. Pure functions, tested in tests/unit.
// Nothing here adds to the report's findings or ranks them differently: the engine ranks fix
// groups, and the viewer shows them in its order.
import type { ContrastFinding, FixGroup, Report, RuleFinding } from "./report";
import { describeColour, formatRatio, unavailableGroupFixReason } from "./words";

export interface Counts {
  failed: { total: number; contrast: number; axe: number };
  needsHuman: { total: number; contrast: number; axe: number };
  notTested: { total: number; contrast: number };
  exempt: number;
  /** False when axe-core didn't run, so its rules weren't checked at all. */
  axeRan: boolean;
}

export function countsFor(report: Report): Counts {
  const axeFailed = report.axe?.failed.length ?? 0;
  const axeHuman = report.axe?.needsHuman.length ?? 0;
  return {
    failed: { total: report.failed.length + axeFailed, contrast: report.failed.length, axe: axeFailed },
    needsHuman: {
      total: report.needsHuman.length + axeHuman,
      contrast: report.needsHuman.length,
      axe: axeHuman,
    },
    notTested: { total: report.notTested.length, contrast: report.notTested.length },
    exempt: report.exempt.length,
    axeRan: report.axe !== null,
  };
}

/** One sample in a fix group: text in `ink` on `ground`, with what was measured. */
export interface Swatch {
  ink: string;
  ground: string;
  /** Text shown beside the sample; the sample itself is never the only signal. */
  label: string;
}

export interface ContrastGroupView {
  kind: "contrast";
  id: string;
  level: FixGroup["level"];
  criteria: string[];
  count: number;
  ink: string;
  headline: string;
  /** The ink as it is now, once per distinct ground, with the lowest ratio measured there. */
  now: Swatch[];
  /** One entry per level that has a shared colour. */
  fixes: { level: "AA" | "AAA"; colour: string; css: string; swatches: Swatch[]; verified: string }[];
  /** Levels with no shared colour, in plain words; levels with the same reason share one entry. */
  unavailable: { levels: string; reason: string }[];
  members: Member[];
}

export interface AxeGroupView {
  kind: "axe-rule";
  id: string;
  level: FixGroup["level"];
  criteria: string[];
  count: number;
  rule: string;
  description: string;
  helpUrl: string | null;
  headline: string;
  members: Member[];
}

export type GroupView = ContrastGroupView | AxeGroupView;

/** A failure in a group: its text (contrast) or element (axe), and its selector. */
export interface Member {
  label: string;
  selector: string;
}

/**
 * Whether one change clears the whole group: an axe-core rule, or a contrast group with a shared
 * colour. A contrast group with no shared colour only holds its failures together.
 */
export function groupClears(group: GroupView): boolean {
  return group.kind === "axe-rule" || group.fixes.length > 0;
}

export function groupViews(report: Report): GroupView[] {
  return report.fixGroups.map((group) => groupView(report, group));
}

export function groupView(report: Report, group: FixGroup): GroupView {
  if (group.kind === "axe-rule") {
    return axeGroupView(report, group);
  }
  return contrastGroupView(report, group);
}

function contrastGroupView(report: Report, group: FixGroup): ContrastGroupView {
  const contrast = group.contrast;
  if (contrast === null) {
    throw new Error(`Fix group ${group.id} is a contrast group with no contrast details.`);
  }
  const members = group.findings.map((index) => memberFinding(report.failed, index, group.id));

  // The lowest ratio measured on each ground, from the members themselves.
  const now = contrast.grounds.map((ground): Swatch => {
    const ratios = members.filter((m) => m.ground === ground).map((m) => m.ratio);
    const worst = ratios.length > 0 ? Math.min(...ratios) : null;
    const measured = worst === null ? "" : `: ${formatRatio(worst)}`;
    return {
      ink: contrast.ink,
      ground,
      label: `Now: ${describeColour(contrast.ink)} on ${ground}${measured}`,
    };
  });

  const fixes = contrast.fixes.map((fix) => ({
    level: fix.level,
    colour: fix.colour,
    css: `color: ${fix.colour};`,
    swatches: contrast.grounds.map(
      (ground): Swatch => ({ ink: fix.colour, ground, label: `${fix.level} fix: ${fix.colour} on ${ground}` }),
    ),
    verified:
      group.count === 1
        ? `Verified: applied and measured again in the page, the contrast was ${formatRatio(fix.measuredWorstRatio)}.`
        : `Verified: applied to all ${group.count} together and measured again in the page, ` +
          `the lowest contrast was ${formatRatio(fix.measuredWorstRatio)}.`,
  }));

  // "No shared AA or AAA colour" once, rather than the same reason twice.
  const unavailable: { levels: string; reason: string }[] = [];
  for (const reason of new Set(contrast.unavailableFixes.map((gap) => gap.reason))) {
    const levels = contrast.unavailableFixes.filter((gap) => gap.reason === reason).map((gap) => gap.level);
    unavailable.push({ levels: levels.join(" or "), reason: unavailableGroupFixReason(reason) });
  }

  return {
    kind: "contrast",
    id: group.id,
    level: group.level,
    criteria: group.criteria,
    count: group.count,
    ink: contrast.ink,
    headline: contrastHeadline(contrast.ink, fixes),
    now,
    fixes,
    unavailable,
    members: members.map((m) => ({ label: m.text === "" ? "(no text)" : m.text, selector: m.selector })),
  };
}

function contrastHeadline(ink: string, fixes: { level: string; colour: string }[]): string {
  const from = describeColour(ink);
  const [first, second] = fixes;
  if (first === undefined) {
    return `Text in ${from}: no single replacement colour`;
  }
  if (second === undefined) {
    return `Change text colour ${from} to ${first.colour} (${first.level})`;
  }
  return `Change text colour ${from} to ${first.colour} (${first.level}) or ${second.colour} (${second.level})`;
}

function axeGroupView(report: Report, group: FixGroup): AxeGroupView {
  const rule = group.axeRule;
  if (rule === null) {
    throw new Error(`Fix group ${group.id} is an axe-core group with no rule details.`);
  }
  const failed = report.axe?.failed ?? [];
  const members = group.findings.map((index) => {
    const finding: RuleFinding = memberFinding(failed, index, group.id);
    return { label: finding.html === "" ? finding.selector : finding.html, selector: finding.selector };
  });
  return {
    kind: "axe-rule",
    id: group.id,
    level: group.level,
    criteria: group.criteria,
    count: group.count,
    rule: rule.rule,
    description: rule.description,
    helpUrl: rule.helpUrl,
    headline: `${rule.description} (axe-core rule ${rule.rule})`,
    members,
  };
}

function memberFinding<T extends ContrastFinding | RuleFinding>(list: T[], index: number, groupId: string): T {
  const finding = list[index];
  if (finding === undefined) {
    throw new Error(`Fix group ${groupId} points at finding ${index}, which the report doesn't have.`);
  }
  return finding;
}
