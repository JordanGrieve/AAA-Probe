// Builds the site a second time with the hosted scan switched on, into out-scan/, for the scan
// flow's browser tests and CI's Probe run on the scan pages. out/ stays the build without
// NEXT_PUBLIC_PROBE_API, so both states of the scan box are tested. The API is the mock
// (scripts/mock-api.mjs) unless NEXT_PUBLIC_PROBE_API is already set.
//   node scripts/build-scan.mjs        (npm run build:scan, which generates the types first)
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const next = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const result = spawnSync(process.execPath, [next, "build"], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_PROBE_API: process.env.NEXT_PUBLIC_PROBE_API ?? "http://127.0.0.1:3199",
    // next.config.ts: with output "export", a distDir other than .next is where the site is written.
    PROBE_EXPORT_DIR: "out-scan",
  },
});
process.exit(result.status ?? 1);
