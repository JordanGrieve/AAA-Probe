// The heading of a page with no design of its own (a report that can't be shown): it can take focus.
import type { ReactNode, RefObject } from "react";

export function PageHeader({
  headingId,
  headingRef,
  level = 2,
  title,
}: {
  headingId: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  level?: 1 | 2;
  title: ReactNode;
}) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <div className="page-header">
      <Heading id={headingId} ref={headingRef} tabIndex={-1} className="page-title">
        {title}
      </Heading>
    </div>
  );
}
