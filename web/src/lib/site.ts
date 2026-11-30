// The site's name and address, and the words search engines and link previews see for each page
// it wants found. Kept in one place so the header, the metadata and the sitemap agree.
import type { Metadata } from "next";

export const SITE_NAME = "WCAG Checker";

/** The address the site lives at. Every other address (wcagchecker.dev, the vercel.app one) sends visitors here. */
export const SITE_URL = "https://www.wcagchecker.dev";

/** The page explaining why the site doesn't recommend accessibility overlays and widgets. */
export const OVERLAYS_PATH = "/accessibility-overlays/";

/** The privacy page: who runs the site, what it keeps and for how long, and people's rights. */
export const PRIVACY_PATH = "/privacy/";

/** The pages listed in the sitemap: the ones worth finding from a search. */
export const INDEXED_PATHS = ["/", "/view/", OVERLAYS_PATH, PRIVACY_PATH] as const;

/**
 * Metadata for a page people should find from a search: its title, description, its one address
 * (so a copy at another address isn't counted separately) and the same words for link previews.
 */
export function pageMetadata({
  path,
  title,
  description,
  absoluteTitle = false,
  type = "website",
}: {
  path: string;
  title: string;
  description: string;
  /** True when `title` already names the site, so the " | WCAG Checker" ending isn't added. */
  absoluteTitle?: boolean;
  type?: "website" | "article";
}): Metadata {
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { type, url: path, title, description, siteName: SITE_NAME, locale: "en_GB" },
    twitter: { card: "summary", title, description },
  };
}

/** For pages that only make sense to the person who has them open: a scan's progress, its report, the examples. */
export const NOT_INDEXED: Metadata["robots"] = { index: false, follow: true };
