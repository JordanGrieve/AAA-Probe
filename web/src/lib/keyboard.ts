// The Keyboard tab: the order Tab took through the page, from the report's interaction section
// (Probe's keyboard walk), each stop with its findings. Pure functions, tested in
// tests/unit/keyboard.test.ts.
import { entriesFor, type Entry } from "./findings";
import type { Evidence, Interaction, Report, TabStop } from "./report";
import { plural } from "./words";

export interface StopView {
  index: number;
  /** Its name in quotes, or what it is when it has none. */
  label: string;
  role: string;
  selector: string;
  frame: boolean;
  box: TabStop["box"];
  /** The keyboard and voice findings about this element, in report order. */
  findings: Entry[];
}

/** Every stop, in tab order, with the keyboard and voice findings about its element. */
export function stopViews(report: Report): StopView[] {
  const interaction = report.interaction;
  if (interaction === null) return [];
  const findings = entriesFor(report).filter(
    (e) => e.item.kind === "rule" && (e.item.finding.probe === "keyboard" || e.item.finding.probe === "voice"),
  );
  return interaction.keyboard.tabOrder.map((stop) => ({
    index: stop.index,
    label: stopLabel(stop),
    role: stop.role,
    selector: stop.selector,
    frame: stop.frame,
    box: stop.box,
    findings: findings.filter((e) => e.item.finding.selector === stop.selector),
  }));
}

/** "“Search”", or what it is when it has no name: "a link with no name", "an element with no name". */
export function stopLabel(stop: Pick<TabStop, "name" | "role" | "frame">): string {
  if (stop.name.trim() !== "") return `“${stop.name.trim()}”`;
  if (stop.frame) return "a frame with no name";
  const role = stop.role.trim() === "" || stop.role === "generic" ? "element" : stop.role;
  return `${/^[aeiou]/.test(role) ? "an" : "a"} ${role} with no name`;
}

/** How the walk went, in one sentence. */
export function walkSentence(interaction: Interaction | null): string {
  if (interaction === null) {
    return "This report is from before WCAG Checker walked pages with the keyboard, so there is no tab order. Scan the page again to see it.";
  }
  const k = interaction.keyboard;
  const stops = plural(k.tabOrder.length, "stop", "stops");
  switch (k.ended) {
    case "end-of-page":
      return `WCAG Checker pressed Tab from the top of the page and reached ${stops}, then the end of the page.`;
    case "no-stops":
      return "WCAG Checker pressed Tab from the top of the page and reached nothing: no link, button or field took focus.";
    case "stop-limit":
      return `WCAG Checker pressed Tab from the top of the page and stopped after ${stops}, the most it checks on one page. The rest of the page wasn't walked.`;
    case "time-limit":
      return `WCAG Checker pressed Tab from the top of the page and stopped after ${stops}, when the walk ran out of time. The rest of the page wasn't walked.`;
    case "trapped":
      return `WCAG Checker pressed Tab from the top of the page and got stuck after ${stops}: focus went round and couldn't move on, so the rest of the page wasn't reached.`;
  }
}

/** Frames Tab went into, which Probe doesn't look inside; null when there were none. */
export function framesSentence(interaction: Interaction | null): string | null {
  if (interaction === null || interaction.keyboard.framesEntered === 0) return null;
  const n = interaction.keyboard.framesEntered;
  return `Tab went into ${plural(n, "frame", "frames")}; the stops inside ${n === 1 ? "it" : "them"} aren't listed or checked.`;
}

/**
 * Where a stop's box sits on the screenshot, as percentages of its width and height, so it
 * stays in place however wide the picture is drawn. Null when it has no box or lies outside.
 */
export function markerPlace(
  box: TabStop["box"],
  evidence: Evidence | null,
): { left: number; top: number; width: number; height: number } | null {
  if (box === null || evidence === null || evidence.width <= 0 || evidence.height <= 0) return null;
  if (box.x >= evidence.width || box.y >= evidence.height || box.x + box.width <= 0 || box.y + box.height <= 0)
    return null;
  const left = Math.max(0, box.x);
  const top = Math.max(0, box.y);
  const right = Math.min(evidence.width, box.x + box.width);
  const bottom = Math.min(evidence.height, box.y + box.height);
  return {
    left: (left / evidence.width) * 100,
    top: (top / evidence.height) * 100,
    width: ((right - left) / evidence.width) * 100,
    height: ((bottom - top) / evidence.height) * 100,
  };
}
