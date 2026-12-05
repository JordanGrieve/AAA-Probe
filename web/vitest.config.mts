import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for the logic in src/lib: plain functions, run in Node with no browser.
// The pages themselves are tested by Playwright against the built site (tests/e2e).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    // Only with --coverage (`npm run test:coverage`, which ./check.sh runs): src/lib is where the
    // logic lives (ENGINEERING.md §2); components are covered in a browser by Playwright instead.
    coverage: {
      provider: "v8",
      include: ["src/lib/**"],
      reporter: ["text-summary"],
      // Inside node_modules, so no report lands where Prettier, ESLint or git would see it.
      reportsDirectory: "node_modules/.vitest-coverage",
      // A floor that only rises: what src/lib had when coverage was first measured (December 2026:
      // 93.4%, 88.29%, 93.35%, 93.96%), rounded down. Raise them when coverage rises; never lower.
      thresholds: {
        statements: 93,
        branches: 88,
        functions: 93,
        lines: 93,
      },
    },
  },
});
