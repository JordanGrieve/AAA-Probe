// Buttons (globals.css, "Buttons"): white with a 4.8:1 border, or the indigo primary; at least
// 44px each way. Button is a <button>, for an action; ButtonLink is a link drawn as a button, for
// going somewhere. The only place the .button classes are written (eslint.config.mjs refuses
// them anywhere else).
import type { ComponentProps, ComponentPropsWithoutRef, ReactNode } from "react";
import { SiteLink } from "./SiteLink";

export type ButtonVariant = "default" | "primary" | "on-deep";
export type ButtonSize = "small" | "default" | "large";

interface Look {
  /** "primary": the page's one main action, in the accent. "on-deep": outlined in white, on a deep band. */
  variant?: ButtonVariant;
  size?: ButtonSize;
}

function buttonClasses({ variant = "default", size = "default" }: Look, className: string | undefined): string {
  const classes = ["button"];
  if (variant !== "default") classes.push(`button-${variant}`);
  if (size !== "default") classes.push(`button-${size}`);
  if (className !== undefined) classes.push(className);
  return classes.join(" ");
}

/** A <button>: type="button" unless given another. Every other prop (aria-*, ref, onClick) goes on to it. */
export function Button({ variant, size, className, type = "button", ...rest }: ComponentProps<"button"> & Look) {
  return <button type={type} className={buttonClasses({ variant, size }, className)} {...rest} />;
}

/**
 * A link drawn as a button (SiteLink): a page of this site ("/example/") goes through next/link;
 * a place on a page ("/#scan-url", "#finding-…") or another site's address is a plain <a>, so
 * the browser moves the keyboard to the place.
 */
export function ButtonLink({
  variant,
  size,
  className,
  href,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"a">, "href"> & Look & { href: string; children: ReactNode }) {
  return (
    <SiteLink href={href} className={buttonClasses({ variant, size }, className)} {...rest}>
      {children}
    </SiteLink>
  );
}
