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
  },
});
