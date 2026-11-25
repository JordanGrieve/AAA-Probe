// robots.txt: everything may be crawled. Pages that shouldn't show in results (a scan's progress,
// its report, the examples) say so themselves with a robots meta tag, which a crawler can only
// read if it is allowed to fetch the page.
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// A static export writes robots.txt once, at build time.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
