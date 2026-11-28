"use client";

// What shows, inside the site's header and footer, when something on a page throws while it is
// drawn (Next.js puts this error boundary around every page), instead of a blank page. Almost
// always a report file that gets through the viewer's checks but holds something it can't draw. Focus
// moves to the heading, so a screen reader hears what happened. "Try again" draws the page afresh:
// the viewer starts over, ready for another file.
import { useEffect, useRef } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { VIEWER_PATH } from "@/lib/links";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div className="page error-page">
      <PageHeader headingId="error-heading" headingRef={heading} level={1} title="This report couldn’t be shown" />
      <p>
        Something in it isn&rsquo;t what WCAG Checker expected, so the page stopped drawing it. The file was read here
        in your browser: nothing was sent anywhere.
      </p>
      <p>
        Try again, or open the report again from its file. If it happens again, the file may be damaged or not a WCAG
        Checker report.
      </p>
      <p className="button-row">
        <Button variant="primary" onClick={retry}>
          Try again
        </Button>
        <ButtonLink href={VIEWER_PATH}>Open a report</ButtonLink>
        <ButtonLink href="/">Go to the home page</ButtonLink>
      </p>
    </div>
  );
}
