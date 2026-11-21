import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Probe report viewer",
  description: "Opens Probe's accessibility reports in your browser. Nothing is uploaded.",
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
            <Link href="/">Probe report viewer</Link>
          </p>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <p>
            Reports open in your browser and stay there. This site has no server code, no analytics and no
            third-party requests, and nothing you open is uploaded.
          </p>
        </footer>
      </body>
    </html>
  );
}
