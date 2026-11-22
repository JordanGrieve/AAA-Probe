import type { Metadata } from "next";
import { ScanPage } from "@/components/ScanPage";
import { scanApiBase } from "@/lib/scan-api";

export const metadata: Metadata = {
  title: "Scan report: Probe",
};

// A hosted scan's permalink: /r/?id=<id> (FRONTEND-PLAN §5). Shows the finished report; a scan
// still running is sent to its progress page, /scan/?id=<id>.
export default function Permalink() {
  return <ScanPage api={scanApiBase(process.env.NEXT_PUBLIC_PROBE_API)} mode="permalink" />;
}
