// The site's address and the files search engines read (src/lib/site.ts, app/robots.ts,
// app/sitemap.ts).
import { describe, expect, it } from "vitest";
import robots from "../../src/app/robots";
import sitemap from "../../src/app/sitemap";
import { INDEXED_PATHS, LINK_PREVIEW, NOT_INDEXED, OVERLAYS_PATH, SITE_URL, pageMetadata } from "../../src/lib/site";
import { bannedWordsIn } from "../wording";

describe("the site's address", () => {
  it("is the www address on its own domain, over https, with no slash at the end", () => {
    expect(SITE_URL).toBe("https://www.wcagchecker.dev");
  });
});

describe("sitemap.xml", () => {
  it("lists the home page, the overlays page and the privacy page, at the site's own address", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://www.wcagchecker.dev/",
      "https://www.wcagchecker.dev/accessibility-overlays/",
      "https://www.wcagchecker.dev/privacy/",
    ]);
  });

  it("never lists a scan, a report link or an example", () => {
    for (const path of INDEXED_PATHS) {
      expect(path).not.toMatch(/^\/(scan|r|example)\//);
    }
  });
});

describe("robots.txt", () => {
  it("lets every crawler fetch every page, and points to the sitemap", () => {
    const file = robots();
    expect(file.rules).toEqual({ userAgent: "*", allow: "/" });
    expect(file.sitemap).toBe("https://www.wcagchecker.dev/sitemap.xml");
  });
});

describe("pageMetadata", () => {
  const meta = pageMetadata({ path: OVERLAYS_PATH, title: "A title", description: "Words.", type: "article" });

  it("gives the page one address, and the same words to link previews", () => {
    expect(meta.alternates?.canonical).toBe(OVERLAYS_PATH);
    expect(meta.openGraph).toMatchObject({
      type: "article",
      url: OVERLAYS_PATH,
      title: "A title",
      description: "Words.",
      siteName: "WCAG Checker",
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: "A title", description: "Words." });
  });

  it("names the site's picture for link previews, with words for it, on the page itself", () => {
    // A page's openGraph replaces the layout's, so a page that left the picture out would have none.
    expect(meta.openGraph?.images).toEqual([LINK_PREVIEW]);
    expect(meta.twitter?.images).toEqual([LINK_PREVIEW]);
    expect(LINK_PREVIEW).toMatchObject({ url: "/link-preview.png", width: 1200, height: 630 });
    expect(LINK_PREVIEW.alt).toContain("WCAG Checker");
    expect(bannedWordsIn(LINK_PREVIEW.alt, true)).toEqual([]);
  });

  it("adds the site's name to the title unless the title already has it", () => {
    expect(meta.title).toBe("A title");
    expect(pageMetadata({ path: "/", title: "WCAG Checker: x", description: "", absoluteTitle: true }).title).toEqual({
      absolute: "WCAG Checker: x",
    });
  });

  it("keeps pages out of search results, while their links are still followed", () => {
    expect(NOT_INDEXED).toEqual({ index: false, follow: true });
  });
});
