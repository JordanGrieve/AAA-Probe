import type { Metadata, Viewport } from "next";
import { Sora } from "next/font/google";
import { SiteLink } from "@/components/ui/SiteLink";
import { BrandMark } from "@/components/BrandMark";
import { HeaderScroll } from "@/components/HeaderScroll";
import { JUMPED_SCRIPT, LiftIn } from "@/components/LiftIn";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNav } from "@/components/SiteNav";
import { SkipLink } from "@/components/SkipLink";
import { scanApiBase } from "@/lib/scan-api";
import { LINK_PREVIEW, SITE_NAME, SITE_URL } from "@/lib/site";
import "./tokens.css";
import "./globals.css";

// The wordmark's typeface. next/font downloads it when the site is built and serves it from
// the site itself, so a visit makes no request to Google (or anyone else).
const brandFont = Sora({ subsets: ["latin"], weight: "800", variable: "--font-brand", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description:
    "A free WCAG 2.2 accessibility checker: colour contrast measured from real pixels, every fix tested in the page, and a list of what still needs a person.",
  applicationName: SITE_NAME,
  // For pages that don't name their own (a report's link, the examples): the site's picture.
  openGraph: { siteName: SITE_NAME, locale: "en_GB", images: [LINK_PREVIEW] },
  twitter: { card: "summary_large_image", images: [LINK_PREVIEW] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
  // The site header's white (--color-surface), for the browser's own toolbar where it takes one.
  // Written out, not var(--color-surface): it goes into <meta name="theme-color">, which the
  // browser reads as a colour before any CSS. tests/e2e/seo.spec.ts keeps it equal to the token.
  themeColor: "#ffffff",
};

/**
 * Runs in the page's head, before anything is drawn, so nothing moves when React starts (layout
 * shift, which on a slow connection moved whole pages):
 * - data-js: the page has JavaScript, so controls that need it (the narrow header's Menu button,
 *   the questions' buttons) are drawn in their working state from the start. Without JavaScript
 *   nothing is marked, and the links and answers show as they are.
 * - data-view-pending: the address names a view (a report's tab, filters, an open finding),
 *   which the built page, written with no address, can't show. A report and the footer stay
 *   invisible (taking their place) until React has drawn that view (useViewState clears it).
 *   If React never does, the page shows anyway after 8 seconds.
 */
const BEFORE_FIRST_PAINT =
  'var d=document.documentElement;d.setAttribute("data-js","");' +
  'if(location.search||location.hash){d.setAttribute("data-view-pending","");' +
  'setTimeout(function(){d.removeAttribute("data-view-pending")},8000)}';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Read at build time, written out in full so Next.js can put its value in.
  const scanOn = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API) !== null;
  return (
    // The scripts below mark <html> (data-js, data-view-pending, data-jumped) before React starts.
    // React never sees the marks in the built HTML; suppressHydrationWarning keeps the development
    // server from warning about them (a production build doesn't).
    <html lang="en-GB" className={brandFont.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BEFORE_FIRST_PAINT }} />
        {/* Before anything is drawn: opened at a #place, nothing rises (components/LiftIn.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: JUMPED_SCRIPT }} />
      </head>
      <body>
        <SkipLink />
        <header className="site-header">
          <div className="site-header-inner">
            <p className="site-name">
              <SiteLink href="/" className="brand">
                <BrandMark />
                <span className="brand-name">{SITE_NAME}</span>
              </SiteLink>
            </p>
            <SiteNav scanOn={scanOn} />
          </div>
        </header>
        <HeaderScroll />
        <LiftIn />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter scanOn={scanOn} />
      </body>
    </html>
  );
}
