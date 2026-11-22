import type { Metadata } from "next";
import { ScanPage } from "@/components/ScanPage";
import { scanApiBase } from "@/lib/scan-api";

export const metadata: Metadata = {
  title: "Scanning a page: Probe",
};

// A hosted scan's progress, then its report: /scan/?id=<id> (FRONTEND-PLAN §5). The id is in
// the query because the site is a static export. NEXT_PUBLIC_PROBE_API is read at build time,
// written out in full so Next.js can put its value in.
export default function Scan() {
  return <ScanPage api={scanApiBase(process.env.NEXT_PUBLIC_PROBE_API)} mode="scan" />;
}
