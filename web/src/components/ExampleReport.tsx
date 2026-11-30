"use client";

// One bundled example report (lib/example.ts, read when the site is built): under its
// introduction on /example/ itself (design B), or on its own on /example/<name>/.
import { useRef } from "react";
import type { ViewPage } from "@/lib/view-page";
import { ExampleIntro } from "./ExampleIntro";
import { ReportView } from "./ReportView";
import { useViewState } from "./useAddress";

interface Props {
  page: ViewPage;
  /** /example/ itself introduces its example (design B); /example/<name>/ shows the report alone. */
  intro?: boolean;
}

export function ExampleReport({ page, intro = false }: Props) {
  const reportHeading = useRef<HTMLHeadingElement>(null);
  // The filters, tab and open finding come from the address (lib/url-state.ts).
  const { view, fragment, changeView, hrefFor } = useViewState();
  return (
    <div className={intro ? undefined : "example-alone"}>
      {intro && <ExampleIntro />}
      <ReportView
        page={page}
        headingRef={reportHeading}
        header={intro ? "compact" : "full"}
        view={view}
        onViewChange={changeView}
        hrefFor={hrefFor}
        fragment={fragment}
      />
    </div>
  );
}
