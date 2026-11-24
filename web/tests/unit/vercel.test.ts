// The security headers Vercel sends with every page of the site (web/vercel.json). The local
// test server doesn't read vercel.json, so this checks the file itself.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf-8")) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};

describe("vercel.json", () => {
  const everyPage = config.headers.find((rule) => rule.source === "/(.*)");
  const header = (key: string) => everyPage?.headers.find((h) => h.key === key)?.value;

  it("sends the security headers with every page", () => {
    expect(everyPage).toBeDefined();
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Permissions-Policy")).toContain("camera=()");
  });

  it("never lets another site show the pages in a frame", () => {
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  it("doesn't restrict scripts or frames the pages load themselves (Turnstile's included)", () => {
    const csp = header("Content-Security-Policy") ?? "";
    expect(csp).not.toMatch(/\b(default-src|script-src|frame-src|connect-src)\b/);
  });
});
