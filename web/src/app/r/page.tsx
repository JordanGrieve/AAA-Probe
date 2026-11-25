import type { Metadata } from "next";
import { ScanPage } from "@/components/ScanPage";
import { scanApiBase } from "@/lib/scan-api";
import { NOT_INDEXED } from "@/lib/site";

export const metadata: Metadata = {
  title: "Scan report",
  // One person's scan, reached only from its own link.
  robots: NOT_INDEXED,
};

// A hosted scan's permalink: /r/?id=<id> (FRONTEND-PLAN §5). Shows the finished report; a scan
// still running is sent to its progress page, /scan/?id=<id>.
export default function Permalink() {
  return <ScanPage api={scanApiBase(process.env.NEXT_PUBLIC_PROBE_API)} mode="permalink" />;
}
