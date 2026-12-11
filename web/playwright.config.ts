import { defineConfig, devices } from "@playwright/test";

// Tests the built site, served as plain files, as Vercel and CI serve it, so what is tested is
// what ships. Two builds (README, "Browser tests"):
// - out/ (npm run build), without NEXT_PUBLIC_PROBE_API: the example reports, and the scan box
//   switched off.
// - out-scan/ (npm run build:scan), with NEXT_PUBLIC_PROBE_API set to the mock API
//   (scripts/mock-api.mjs), which is started here too: the scan flow, tests/e2e/scan-flow.spec.ts,
//   a check of several pages, tests/e2e/check-flow.spec.ts, and reports changed by hand shown
//   at a permalink, tests/e2e/report-variants.spec.ts, and the "Scan a page" links, which only
//   it has, tests/e2e/fragment-links-scan.spec.ts, and the target sizes on the scan's pages,
//   tests/e2e/touch-targets-scan.spec.ts, and what every page is held to, zoom-scan.spec.ts and
//   every-page-scan.spec.ts.
const PORT = 3100;
const SCAN_PORT = 3101;
const MOCK_API_PORT = 3199;
const SCAN_SPEC =
  /(scan-flow|check-flow|report-variants|layout-shift-scan|fragment-links-scan|touch-targets-scan|zoom-scan|every-page-scan)\.spec\.ts$/;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    trace: "retain-on-failure",
    // Pages rise into place as they open (components/LiftIn.tsx), so with motion on, where
    // anything is depends on when it is measured. Tests of the motion itself turn it on with
    // test.use({ reducedMotion: "no-preference" }): lift-in, faq and menu.
    reducedMotion: "reduce",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: SCAN_SPEC,
      use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${PORT}` },
    },
    {
      name: "scan-flow",
      testMatch: SCAN_SPEC,
      // A mock scan takes six polls, about seven seconds with the poller's back-off.
      expect: { timeout: 15_000 },
      use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${SCAN_PORT}` },
    },
  ],
  webServer: [
    {
      command: `node scripts/serve.mjs out ${PORT}`,
      url: `http://127.0.0.1:${PORT}/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node scripts/serve.mjs out-scan ${SCAN_PORT}`,
      url: `http://127.0.0.1:${SCAN_PORT}/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node scripts/mock-api.mjs ${MOCK_API_PORT}`,
      // A finished audit the mock knows from the start (scripts/mock-api-presets.json).
      url: `http://127.0.0.1:${MOCK_API_PORT}/v1/audits/00000000-0000-4000-8000-000000000001`,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
