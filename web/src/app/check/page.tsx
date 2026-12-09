import type { Metadata } from "next";
import { CheckPage } from "@/components/CheckPage";
import { scanApiBase } from "@/lib/scan-api";
import { NOT_INDEXED } from "@/lib/site";

export const metadata: Metadata = {
  title: "Checking pages",
  // One person's check, reached only from its own link.
  robots: NOT_INDEXED,
};

// A check of several pages of one site: its progress, then its overview, /check/?id=<id>
// (FRONTEND-PLAN §5, GET /v1/checks/{id}). The id is in the query because the site is a static
// export. NEXT_PUBLIC_PROBE_API is read at build time, written out in full so Next.js can put its
// value in.
export default function Check() {
  return <CheckPage api={scanApiBase(process.env.NEXT_PUBLIC_PROBE_API)} />;
}
