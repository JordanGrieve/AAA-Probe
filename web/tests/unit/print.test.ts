import { describe, expect, it } from "vitest";
import { MAX_HEADER_URL, cssString, printMarginCss } from "@/lib/print";

describe("cssString", () => {
  it("leaves plain URL text readable", () => {
    expect(cssString("https://example.com/a/b")).toBe('"https://example.com/a/b"');
  });

  it("escapes quotes, backslashes and anything that could end the style element", () => {
    const out = cssString('a"b\\c</style><script>x</script>;}');
    expect(out).toBe('"a\\22 b\\5c c\\3c /style\\3e \\3c script\\3e x\\3c /script\\3e \\3b \\7d "');
    // Nothing left that could end the string, the rule or the element.
    const inner = out.slice(1, -1);
    expect(inner).not.toMatch(/["<>;{}]/);
  });

  it("escapes line breaks and characters beyond ASCII by code point", () => {
    expect(cssString("a\nb")).toBe('"a\\a b"');
    expect(cssString("é😀")).toBe('"\\e9 \\1f600 "');
  });
});

describe("printMarginCss", () => {
  it("puts the page's URL at the top and the scan date at the bottom of every sheet", () => {
    const css = printMarginCss("https://example.com/shop", "2026-11-21T21:54:11Z");
    expect(css).toContain('@top-left { content: "https://example.com/shop"; }');
    expect(css).toContain('@bottom-left { content: "WCAG Checker report, scanned 21 November 2026, 21:54 UTC"; }');
    expect(css).toContain("counter(page)");
  });

  it("cuts a very long URL so it fits on one line", () => {
    const css = printMarginCss(`https://example.com/${"x".repeat(200)}`, "2026-11-21T21:54:11Z");
    const top = /@top-left \{ content: "([^"]*)"; \}/.exec(css);
    expect(top?.[1]).toBeDefined();
    expect(top![1]!.length).toBeLessThan(MAX_HEADER_URL + 10);
    expect(top![1]).toContain("\\2026 ");
  });
});
