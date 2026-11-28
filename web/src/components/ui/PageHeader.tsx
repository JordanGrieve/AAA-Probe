// A page's or report's header: an optional kicker above the heading, the heading (which can take
// focus), a line of facts, and actions on the right (wrapping under it on narrow windows).
import type { ReactNode, RefObject } from "react";

export function PageHeader({
  headingId,
  headingRef,
  level = 2,
  kicker,
  title,
  meta,
  actions,
}: {
  headingId: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  level?: 1 | 2;
  kicker?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <div className="page-header">
      <div className="page-header-text">
        <Heading id={headingId} ref={headingRef} tabIndex={-1} className="page-title">
          {kicker !== undefined && <span className="eyebrow eyebrow-muted page-kicker">{kicker}</span>}
          {title}
        </Heading>
        {meta !== undefined && <div className="page-meta">{meta}</div>}
      </div>
      {actions !== undefined && <div className="page-actions">{actions}</div>}
    </div>
  );
}
