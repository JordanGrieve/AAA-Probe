// Tags (globals.css, "Tags"): a number or a few words in a small shape. The size is the shape,
// the tone the colours; the words always say it, so tone is never the only signal, and a count is
// how many, never a grade. The only place the .tag classes are written (eslint.config.mjs refuses
// them, and the old .pill, .state-tag, .level-box and .rule-tile, anywhere else).
import type { HTMLAttributes, ReactNode } from "react";
import type { DetailFinding } from "@/lib/findings";
import { STATE_LABELS } from "@/lib/words";

/**
 * - "accent": indigo on pale indigo, for what holds findings (a count above 0, a failure).
 * - "neutral": muted on white with a light edge (a count of 0).
 * - "quiet": on the sunken grey (what needs a person).
 * - "outline": text colour on white with a text-coloured edge (a WCAG level).
 * - "problem": text colour on the pale problem ground, with the problem's edge and a solid
 *   square before the words (a scan that stopped).
 */
export type TagTone = "accent" | "neutral" | "quiet" | "outline" | "problem";

/**
 * - "small": a level in a small box ("AA").
 * - "medium": a count in a pill ("12"), the tabs' counts.
 * - "large": a few words in a pill ("Needs a human").
 * - "tile": a 40px square with a short sign in it, beside a row ("</>", "A").
 * - "tile-large": the same square with its sign at the text's own size, in a fix card.
 */
export type TagSize = "small" | "medium" | "large" | "tile" | "tile-large";

export function Tag({
  tone,
  size,
  as: Element = "span",
  className,
  ...rest
}: HTMLAttributes<HTMLElement> & { tone: TagTone; size: TagSize; as?: "span" | "p" }) {
  const classes = ["tag", `tag-${size}`, `tag-${tone}`];
  if (className !== undefined) classes.push(className);
  return <Element className={classes.join(" ")} {...rest} />;
}

/** A WCAG level in a small box; "Level" is said to screen readers before it. */
export function LevelTag({ level, className }: { level: string; className?: string }) {
  return (
    <Tag tone="outline" size="small" className={className}>
      <span className="visually-hidden">Level </span>
      {level}
    </Tag>
  );
}

/**
 * Which list a finding is in, as a pill: "Failed" in the accent, the others on grey. The words
 * are the list's name unless given (the finding detail adds why and the level).
 */
export function StateTag({
  state,
  as,
  children,
}: {
  state: DetailFinding["state"];
  as?: "span" | "p";
  children?: ReactNode;
}) {
  return (
    <Tag tone={state === "failed" ? "accent" : "quiet"} size="large" as={as}>
      {children ?? STATE_LABELS[state]}
    </Tag>
  );
}
