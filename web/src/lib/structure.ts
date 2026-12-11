// The Page structure tab (components/StructureView.tsx): the page's headings and landmarks as
// assistive technology gets them, from the report's structure section. Pure functions, tested in
// tests/unit/structure.test.ts.
import type { Landmark, Structure } from "./report";
import { plural } from "./words";

/** How many headings and landmarks the page has, in one sentence. */
export function structureSentence(structure: Structure | null): string {
  if (structure === null) {
    return "The page structure check didn't run: this report is from before WCAG Checker had it.";
  }
  const headings =
    structure.headings.length === 0 ? "no headings" : plural(structure.headings.length, "heading", "headings");
  const landmarks =
    structure.landmarks.length === 0 ? "no landmarks" : plural(structure.landmarks.length, "landmark", "landmarks");
  return `The page has ${headings} and ${landmarks}.`;
}

const LANDMARK_WORDS: Record<Landmark["role"], string> = {
  banner: "Banner: the site's header",
  navigation: "Navigation",
  main: "Main content",
  complementary: "Complementary: content beside the main content",
  contentinfo: "Content info: the site's footer",
  search: "Search",
  form: "Form",
  region: "Region",
};

/** A landmark's role in plain words. */
export function landmarkWords(role: Landmark["role"]): string {
  return LANDMARK_WORDS[role];
}

/** A landmark with the landmarks inside it. */
export interface LandmarkNode {
  landmark: Landmark;
  inside: LandmarkNode[];
}

/**
 * The landmarks as the page nests them: the report lists them in page order, each by its
 * selector, and one is inside another when its selector goes on from that one's. A selector starts
 * at the nearest id, so a landmark with an id of its own may be inside another without saying so:
 * it stands on its own here.
 */
export function landmarkTree(landmarks: readonly Landmark[]): LandmarkNode[] {
  const roots: LandmarkNode[] = [];
  const open: LandmarkNode[] = [];
  for (const landmark of landmarks) {
    const node: LandmarkNode = { landmark, inside: [] };
    while (open.length > 0 && !landmark.selector.startsWith(`${open[open.length - 1]!.landmark.selector} > `)) {
      open.pop();
    }
    (open[open.length - 1]?.inside ?? roots).push(node);
    open.push(node);
  }
  return roots;
}
