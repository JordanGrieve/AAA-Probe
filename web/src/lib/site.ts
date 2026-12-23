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

/** The accessibility statement: what is done, what still isn't right, how it is tested, and how to get help. */
export const STATEMENT_PATH = "/accessibility/";

/** The words the site and its reports use, explained (3.1.3, 3.1.4). */
export const WORDS_PATH = "/words/";

/** The pages listed in the sitemap: the ones worth finding from a search. */
export const INDEXED_PATHS = ["/", OVERLAYS_PATH, WORDS_PATH, PRIVACY_PATH, STATEMENT_PATH] as const;

/**
 * The picture a link to the site shows in a preview (a chat, a social post): the size previews
 * ask for, with its words for people who can't see it. Drawn by scripts/og-image.mjs, which says
 * how to redraw it; `alt` is the site's name and the picture's headline, so change both together.
 */
export const LINK_PREVIEW = {
  url: "/link-preview.png",
  width: 1200,
  height: 630,
  alt: `${SITE_NAME}: check a web page against WCAG 2.2, and see how to fix what fails.`,
} as const;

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
    // The picture is named here, not left to the layout: a page that sets openGraph replaces the
    // layout's whole, picture included.
    openGraph: { type, url: path, title, description, siteName: SITE_NAME, locale: "en_GB", images: [LINK_PREVIEW] },
    twitter: { card: "summary_large_image", title, description, images: [LINK_PREVIEW] },
  };
}

/** For pages that only make sense to the person who has them open: a scan's progress, its report, the examples. */
export const NOT_INDEXED: Metadata["robots"] = { index: false, follow: true };
