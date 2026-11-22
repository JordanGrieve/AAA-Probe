import type { Metadata } from "next";
import { Viewer } from "@/components/Viewer";

export const metadata: Metadata = {
  title: "Open a report: Probe report viewer",
};

// The report viewer: open a report, a folder of them or the Action's .zip. It moved here from
// / when / became the landing page (milestone H1).
export default function View() {
  return <Viewer example={false} />;
}
