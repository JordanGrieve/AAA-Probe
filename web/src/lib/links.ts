// Addresses the site links to, kept in one place.

/** The pages of this site. trailingSlash is on (next.config.ts), so each ends in a slash. */
export const EXAMPLE_PATH = "/example/";

/**
 * A hosted scan's progress page, and the permalink of its report. Query strings, not paths
 * (/r/<id>), because the site is a static export with no server to answer unknown paths.
 */
export const SCAN_PATH = "/scan/";
export const PERMALINK_PATH = "/r/";

export function scanHref(id: string): string {
  return `${SCAN_PATH}?id=${encodeURIComponent(id)}`;
}

export function permalinkHref(id: string): string {
  return `${PERMALINK_PATH}?id=${encodeURIComponent(id)}`;
}

/**
 * Whether a link goes through next/link (the app's own navigation): a path on this site with no
 * #place. A link to a place on a page (#scan-url, /#faq-heading) is a plain <a>, which the browser
 * follows itself, moving the keyboard's starting point to the place, so the next Tab goes on from
 * there (2.4.3). next/link only scrolls to it (Next.js 16 leaves focus alone), so the next Tab went
 * on from the link, back down the page. From another page, a plain <a> loads the page afresh.
 */
export function usesClientNavigation(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !href.includes("#");
}
