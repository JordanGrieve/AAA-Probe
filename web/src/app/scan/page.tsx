import type { Metadata } from "next";
import { ScanPage } from "@/components/ScanPage";
import { scanApiBase } from "@/lib/scan-api";
import { NOT_INDEXED } from "@/lib/site";

export const metadata: Metadata = {
  title: "Scanning a page",
  // One person's scan, reached only from its own link.
  robots: NOT_INDEXED,
};

// A hosted scan's progress, then its report: /scan/?id=<id> (FRONTEND-PLAN §5). The id is in
// the query because the site is a static export. NEXT_PUBLIC_PROBE_API is read at build time,
// written out in full so Next.js can put its value in.
export default function Scan() {
  return <ScanPage api={scanApiBase(process.env.NEXT_PUBLIC_PROBE_API)} mode="scan" />;
}
