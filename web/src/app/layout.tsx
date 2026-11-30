import type { Metadata, Viewport } from "next";
import { Sora } from "next/font/google";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { HeaderScroll } from "@/components/HeaderScroll";
import { JUMPED_SCRIPT, LiftIn } from "@/components/LiftIn";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNav } from "@/components/SiteNav";
import { scanApiBase } from "@/lib/scan-api";
import { SITE_NAME, SITE_URL } from "@/lib/site";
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
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
  // The site header's white (--color-surface), for the browser's own toolbar where it takes one.
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Read at build time, written out in full so Next.js can put its value in.
  const scanOn = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API) !== null;
  return (
    // suppressHydrationWarning: the script below may mark <html> data-jumped before React starts.
    <html lang="en-GB" className={brandFont.variable} suppressHydrationWarning>
      <head>
        {/* Before anything is drawn: opened at a #place, nothing rises (components/LiftIn.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: JUMPED_SCRIPT }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="site-header-inner">
            <p className="site-name">
              <Link href="/" className="brand">
                <BrandMark />
                <span className="brand-name">{SITE_NAME}</span>
              </Link>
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
