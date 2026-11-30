"use client";

// What shows, inside the site's header and footer, when something on a page throws while it is
// drawn (Next.js puts this error boundary around every page), instead of a blank page. Almost
// always a report that gets through the checks but holds something the page can't draw. Focus
// moves to the heading, so a screen reader hears what happened. "Try again" draws the page afresh.
import { useEffect, useRef } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div className="page error-page">
      <PageHeader headingId="error-heading" headingRef={heading} level={1} title="This report couldn’t be shown" />
      <p>
        Something in it isn&rsquo;t what WCAG Checker expected, so the page stopped drawing it. Try again, or scan the
        page again from the home page.
      </p>
      <p className="button-row">
        <Button variant="primary" onClick={retry}>
          Try again
        </Button>
        <ButtonLink href="/">Go to the home page</ButtonLink>
      </p>
    </div>
  );
}
