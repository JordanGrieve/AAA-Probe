// The example reports bundled with the viewer: the engine's own fixtures (web/fixtures/,
// written by ReportSchemaTest), imported at build time. They go through the same check as a
// file someone opens, so a fixture the viewer can't read fails the build's prerender.
import auditJson from "../../fixtures/audit.json";
import auditJpg from "../../fixtures/audit.jpg";
import axeJson from "../../fixtures/axe.json";
import axeJpg from "../../fixtures/axe.jpg";
import fixGroupsJson from "../../fixtures/fix-groups.json";
import fixGroupsJpg from "../../fixtures/fix-groups.jpg";
import interactionJson from "../../fixtures/interaction.json";
import interactionJpg from "../../fixtures/interaction.jpg";
import revealJson from "../../fixtures/reveal.json";
import revealJpg from "../../fixtures/reveal.jpg";
import { checkReport } from "./report";
import type { ViewPage } from "./view-page";

const EXAMPLES: { name: string; json: unknown; image: { src: string } }[] = [
  { name: "fix-groups", json: fixGroupsJson, image: fixGroupsJpg },
  { name: "audit", json: auditJson, image: auditJpg },
  { name: "axe", json: axeJson, image: axeJpg },
  { name: "reveal", json: revealJson, image: revealJpg },
  { name: "keyboard", json: interactionJson, image: interactionJpg },
];

/**
 * The keyboard example is the engine's keyboard self-test page: built to trip every keyboard and
 * voice rule, not a page like the ones people scan, so the landing page doesn't draw from it.
 */
export const KEYBOARD_EXAMPLE = "keyboard";

/** The examples' names, in list order. Each has its own page at /example/<name>/. */
export const EXAMPLE_NAMES = EXAMPLES.map((e) => e.name);

export function examplePages(): ViewPage[] {
  return EXAMPLES.map(({ name, json, image }) => {
    const parsed = checkReport(json, `${name}.json`);
    if (!parsed.ok) {
      throw new Error(`The bundled example ${name}.json can't be shown: ${parsed.message}`);
    }
    return {
      key: `example/${name}`,
      report: parsed.report,
      imageUrl: image.src,
      screenshotProblem: null,
      problem: null,
      unscanned: null,
    };
  });
}
