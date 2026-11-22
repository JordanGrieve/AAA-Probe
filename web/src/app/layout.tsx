import type { Metadata, Viewport } from "next";
import { Sora } from "next/font/google";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { HeaderScroll } from "@/components/HeaderScroll";
import { SiteNav } from "@/components/SiteNav";
import { scanApiBase } from "@/lib/scan-api";
import "./globals.css";

// The wordmark's typeface. next/font downloads it when the site is built and serves it from
// the site itself, so a visit makes no request to Google (or anyone else).
const brandFont = Sora({ subsets: ["latin"], weight: "800", variable: "--font-brand", display: "swap" });

export const metadata: Metadata = {
  title: "Probe",
  description:
    "Probe checks web pages against WCAG 2.2 and shows what it measured. Its report viewer opens reports in your browser; nothing is uploaded.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Read at build time, written out in full so Next.js can put its value in.
  const scanOn = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API) !== null;
  return (
    <html lang="en-GB" className={brandFont.variable}>
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="site-header-inner">
            <p className="site-name">
              <Link href="/" className="brand">
                <BrandMark />
                <span className="brand-name">Probe</span>
              </Link>
            </p>
            <SiteNav scanOn={scanOn} />
          </div>
        </header>
        <HeaderScroll />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <div className="site-footer-inner">
            <p className="footer-brand">
              <BrandMark />
              <span className="brand-name">Probe</span>
            </p>
            <p>
              Reports open in your browser and stay there. This site has no server code, no analytics and no
              third-party requests, and nothing you open is uploaded.
              {scanOn && " A hosted scan sends Probe's scanner only the address you type, and the report comes back from it."}
            </p>
            {/* Straight apostrophe: the wording check allows exactly the report's own notice. */}
            <p className="footer-notice">{"An automated scan can't show a page is accessible. It shows what was measured."}</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
