// The design system's small pieces (globals.css, "Components"): a card, a count pill and a
// page header. Plain elements with classes, so they print and work without script.
import type { ReactNode, RefObject } from "react";

/** A white card with a border. `labelledBy` names it as a region by its heading. */
export function Card({
  children,
  className,
  labelledBy,
  as: Tag = "section",
  testId,
  id,
}: {
  children: ReactNode;
  className?: string;
  labelledBy?: string;
  as?: "section" | "div" | "aside" | "article";
  testId?: string;
  id?: string;
}) {
  return (
    <Tag
      id={id}
      className={className === undefined ? "card" : `card ${className}`}
      aria-labelledby={labelledBy}
      data-testid={testId}
    >
      {children}
    </Tag>
  );
}

/**
 * A count in a pill: how many, never a grade. `tone` "accent" for counts that hold findings,
 * "neutral" for zero or for other counts; the number is always written, so tone is never the
 * only signal.
 */
export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "accent" | "neutral" }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

/**
 * A page's or report's header: an optional kicker above the heading, the heading (which can take
 * focus), a line of facts, and actions on the right (wrapping under it on narrow windows).
 */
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
          {kicker !== undefined && <span className="page-kicker">{kicker}</span>}
          {title}
        </Heading>
        {meta !== undefined && <div className="page-meta">{meta}</div>}
      </div>
      {actions !== undefined && <div className="page-actions">{actions}</div>}
    </div>
  );
}
