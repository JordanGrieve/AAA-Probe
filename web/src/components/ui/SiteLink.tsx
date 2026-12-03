// A link, as the element that suits where it goes: next/link for a page of this site, a plain <a>
// for a place on a page (#scan-url, /#faq-heading) or another site. The browser follows a link to
// a place itself and moves the keyboard there; next/link would only scroll (lib/links.ts,
// usesClientNavigation). Every other prop (className, aria-*, onClick) goes on to the <a>.
import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { usesClientNavigation } from "@/lib/links";

export function SiteLink({
  href,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"a">, "href"> & { href: string; children: ReactNode }) {
  if (usesClientNavigation(href)) {
    return (
      <Link href={href} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}
