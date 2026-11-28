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
