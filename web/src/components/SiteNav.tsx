"use client";

// The site's header links. The link for the page you are on is marked (aria-current="page"),
// in words for a screen reader and, on screen, by a bar under it and bolder text as well as a
// soft ground, so not by colour alone.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { EXAMPLE_PATH, GITHUB_ACTION_URL, VIEWER_PATH } from "@/lib/links";

/** True when `path` is the page at `href` or one under it ("/example/" covers "/example/audit/"). */
export function isCurrent(path: string, href: string): boolean {
  const withSlash = path.endsWith("/") ? path : `${path}/`;
  return withSlash === href || withSlash.startsWith(href);
}

export function SiteNav({ scanOn }: { scanOn: boolean }) {
  const path = usePathname() ?? "/";
  const links = [
    { href: VIEWER_PATH, label: "Open a report" },
    { href: EXAMPLE_PATH, label: "Example report" },
  ];
  return (
    <nav aria-label="Site">
      <ul className="site-nav">
        {links.map((link) => (
          <li key={link.href}>
            <Link className="site-nav-link" href={link.href} aria-current={isCurrent(path, link.href) ? "page" : undefined}>
              {link.label}
            </Link>
          </li>
        ))}
        <li>
          {/* Another site: CSS adds an arrow after it, which isn't part of its name. */}
          <a className="site-nav-link site-nav-away" href={GITHUB_ACTION_URL}>
            GitHub Action
          </a>
        </li>
        {scanOn && (
          <li className="site-nav-cta">
            <Link href="/#scan-url" className="button button-primary">
              Scan a page
            </Link>
          </li>
        )}
      </ul>
    </nav>
  );
}
