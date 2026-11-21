import type { Metadata } from "next";
import { Viewer } from "@/components/Viewer";

export const metadata: Metadata = {
  title: "Example report: Probe report viewer",
};

// The bundled example reports, at their own URL so they can be linked to, and so CI can run
// Probe against the viewer with a report open.
export default function Example() {
  return <Viewer example />;
}
