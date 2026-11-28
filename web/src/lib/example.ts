// The example reports bundled with the viewer: the engine's own fixtures (web/fixtures/,
// written by ReportSchemaTest), imported at build time. They go through the same check as a
// file someone opens, so a fixture the viewer can't read fails the build's prerender.
import altJson from "../../fixtures/alt.json";
import altJpg from "../../fixtures/alt.jpg";
import alt320 from "../../fixtures/alt-320.jpg";
import auditJson from "../../fixtures/audit.json";
import auditJpg from "../../fixtures/audit.jpg";
import audit320 from "../../fixtures/audit-320.jpg";
import axeJson from "../../fixtures/axe.json";
import axeJpg from "../../fixtures/axe.jpg";
import axe320 from "../../fixtures/axe-320.jpg";
import fixGroupsJson from "../../fixtures/fix-groups.json";
import fixGroupsJpg from "../../fixtures/fix-groups.jpg";
import fixGroups320 from "../../fixtures/fix-groups-320.jpg";
import interactionJson from "../../fixtures/interaction.json";
import interactionJpg from "../../fixtures/interaction.jpg";
import interaction320 from "../../fixtures/interaction-320.jpg";
import reflowJson from "../../fixtures/reflow.json";
import reflowJpg from "../../fixtures/reflow.jpg";
import reflow320 from "../../fixtures/reflow-320.jpg";
import revealJson from "../../fixtures/reveal.json";
import revealJpg from "../../fixtures/reveal.jpg";
import reveal320 from "../../fixtures/reveal-320.jpg";
import structureJson from "../../fixtures/structure.json";
import structureJpg from "../../fixtures/structure.jpg";
import structure320 from "../../fixtures/structure-320.jpg";
import { checkReport } from "./report";
import type { ViewPage } from "./view-page";

// Each with the title it is shown under: the engine's test pages are titled for its tests ("Audit
// fixture"), which means nothing to a visitor.
const EXAMPLES: { name: string; title: string; json: unknown; image: { src: string }; narrow: { src: string } }[] = [
  {
    name: "fix-groups",
    title: "Demo page: shared colours",
    json: fixGroupsJson,
    image: fixGroupsJpg,
    narrow: fixGroups320,
  },
  { name: "audit", title: "Demo page", json: auditJson, image: auditJpg, narrow: audit320 },
  { name: "axe", title: "Demo page: axe-core rules", json: axeJson, image: axeJpg, narrow: axe320 },
  { name: "reveal", title: "Demo page: revealed on scroll", json: revealJson, image: revealJpg, narrow: reveal320 },
  {
    name: "keyboard",
    title: "Demo page: keyboard and voice control",
    json: interactionJson,
    image: interactionJpg,
    narrow: interaction320,
  },
  { name: "reflow", title: "Demo page: narrow screens", json: reflowJson, image: reflowJpg, narrow: reflow320 },
  {
    name: "structure",
    title: "Demo page: headings and landmarks",
    json: structureJson,
    image: structureJpg,
    narrow: structure320,
  },
  { name: "alt", title: "Demo page: alt text", json: altJson, image: altJpg, narrow: alt320 },
];

/**
 * The example /example/ shows: the one with every kind of result (Failed, Needs a human and Not
 * tested), so a first look shows each part of a report.
 */
export const DEFAULT_EXAMPLE = "audit";

/**
 * The keyboard example is the engine's keyboard self-test page: built to trip every keyboard and
 * voice rule, not a page like the ones people scan, so the landing page doesn't draw from it.
 */
export const KEYBOARD_EXAMPLE = "keyboard";

/** The examples' names, in list order. Each has its own page at /example/<name>/. */
export const EXAMPLE_NAMES = EXAMPLES.map((e) => e.name);

export function examplePages(): ViewPage[] {
  return EXAMPLES.map(({ name, title, json, image, narrow }) => {
    const parsed = checkReport(json, `${name}.json`);
    if (!parsed.ok) {
      throw new Error(`The bundled example ${name}.json can't be shown: ${parsed.message}`);
    }
    const report = { ...parsed.report, target: { ...parsed.report.target, title } };
    return {
      key: `example/${name}`,
      report,
      imageUrl: image.src,
      reflowImageUrl: narrow.src,
      screenshotProblem: null,
      problem: null,
      unscanned: null,
    };
  });
}

/** One example by name, or the default (DEFAULT_EXAMPLE) for a name that isn't one. */
export function examplePage(name: string = DEFAULT_EXAMPLE): ViewPage {
  const pages = examplePages();
  return (
    pages.find((page) => page.key === `example/${name}`) ??
    pages.find((page) => page.key === `example/${DEFAULT_EXAMPLE}`)!
  );
}
