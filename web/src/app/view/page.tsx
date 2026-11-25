import type { Metadata } from "next";
import { Viewer } from "@/components/Viewer";
import { VIEWER_PATH } from "@/lib/links";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: VIEWER_PATH,
  title: "Accessibility report viewer: open WCAG 2.2 reports",
  description:
    "Open WCAG Checker reports, a folder of them or a .zip, in your browser. Nothing is uploaded. Filter findings and record your decisions.",
});

// The report viewer: open a report, a folder of them or a .zip of them. It moved here from
// / when / became the landing page (milestone H1).
export default function View() {
  return <Viewer example={false} />;
}
