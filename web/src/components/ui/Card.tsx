// A card (globals.css, "Cards"): white, a light edge, 12px corners. The only place the .card
// class is written (eslint.config.mjs refuses it anywhere else).
import type { HTMLAttributes } from "react";

export type CardElement = "section" | "div" | "aside" | "article" | "ol" | "ul" | "li";

/**
 * A card as the element that means the thing: a section with a heading (name it with
 * aria-labelledby), a list or a list item, or a plain div. Every other prop (id, aria-*, data-*)
 * goes on to the element.
 */
export function Card({ as: Tag = "section", className, ...rest }: HTMLAttributes<HTMLElement> & { as?: CardElement }) {
  return <Tag className={className === undefined ? "card" : `card ${className}`} {...rest} />;
}
