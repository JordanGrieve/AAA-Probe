import type { Metadata } from "next";
import { ExampleReport } from "@/components/ExampleReport";
import { examplePage } from "@/lib/example";
import { NOT_INDEXED } from "@/lib/site";

export const metadata: Metadata = {
  title: "Example accessibility report",
  description:
    "An example WCAG 2.2 report from WCAG Checker: what failed, what needs a person, and what wasn't tested, with every fix checked in the page.",
  // The examples are the engine's test pages, not pages people search for.
  robots: NOT_INDEXED,
};

// The bundled example reports, at their own URL so they can be linked to, and so CI can run
// Probe against the viewer with a report open.
export default function Example() {
  return <ExampleReport page={examplePage()} intro />;
}
