"use client";

// A link in the footer, marked as the current page when it is (2.4.8): the only part of the footer
// that has to know where it is, so the only part that runs in the browser.
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SiteLink } from "./ui/SiteLink";

export function FooterLinkTo({ href, children }: { href: string; children: ReactNode }) {
  const current = usePathname() === href;
  return (
    <SiteLink href={href} className="target-link footer-link" aria-current={current ? "page" : undefined}>
      {children}
    </SiteLink>
  );
}
