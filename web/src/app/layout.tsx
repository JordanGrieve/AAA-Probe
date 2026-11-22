import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { EXAMPLE_PATH, GITHUB_ACTION_URL, VIEWER_PATH } from "@/lib/links";
import { scanApiBase } from "@/lib/scan-api";
import "./globals.css";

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
    <html lang="en-GB">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="site-header-inner">
            <p className="site-name">
              <Link href="/" className="brand">
                <span className="brand-mark" aria-hidden="true" />
                Probe
              </Link>
            </p>
            <nav aria-label="Site">
              <ul className="site-nav">
                <li>
                  <Link href={VIEWER_PATH}>Open a report</Link>
                </li>
                <li>
                  <Link href={EXAMPLE_PATH}>Example report</Link>
                </li>
                <li>
                  <a href={GITHUB_ACTION_URL}>GitHub Action</a>
                </li>
                {scanOn && (
                  <li>
                    <Link href="/#scan-url" className="button button-primary">
                      Scan a page
                    </Link>
                  </li>
                )}
              </ul>
            </nav>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <div className="site-footer-inner">
            <p className="footer-brand">
              <span className="brand-mark" aria-hidden="true" />
              Probe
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
