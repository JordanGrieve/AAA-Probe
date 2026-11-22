import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { EXAMPLE_PATH, VIEWER_PATH } from "@/lib/links";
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
  return (
    <html lang="en-GB">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="site-header">
          <p className="site-name">
            <Link href="/">Probe</Link>
          </p>
          <nav aria-label="Site">
            <ul className="site-nav">
              <li>
                <Link href={VIEWER_PATH}>Open a report</Link>
              </li>
              <li>
                <Link href={EXAMPLE_PATH}>Example report</Link>
              </li>
            </ul>
          </nav>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <p>
            Reports open in your browser and stay there. This site has no server code, no analytics and no
            third-party requests, and nothing you open is uploaded.
            {scanApiBase(process.env.NEXT_PUBLIC_PROBE_API) !== null &&
              " A hosted scan sends Probe's scanner only the address you type, and the report comes back from it."}
          </p>
        </footer>
      </body>
    </html>
  );
}
