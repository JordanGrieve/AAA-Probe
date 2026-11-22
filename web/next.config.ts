import type { NextConfig } from "next";

// A static site: `next build` writes plain files to out/, with no server code and no API
// routes. Reports are opened from the visitor's own disk and never leave the browser.
const nextConfig: NextConfig = {
  output: "export",
  // Where the site is written: out/ normally. scripts/build-scan.mjs sets PROBE_EXPORT_DIR to
  // write the build with the hosted scan switched on to out-scan/ (with output "export", a
  // distDir other than .next names the export folder; the build's own files stay in .next).
  ...(process.env.PROBE_EXPORT_DIR ? { distDir: process.env.PROBE_EXPORT_DIR } : {}),
  // /example/ becomes example/index.html, so any static file server (python -m http.server
  // in CI, Vercel in production) serves it without rewrites.
  trailingSlash: true,
  // No image optimiser: it needs a server, and every image here is local anyway.
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
