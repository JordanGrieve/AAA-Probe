import { describe, expect, it } from "vitest";
import { checkHref, isPlainClick, permalinkHref, scanHref, usesClientNavigation } from "../../src/lib/links";

describe("usesClientNavigation", () => {
  it("is true for a page of this site, with or without a query", () => {
    expect(usesClientNavigation("/")).toBe(true);
    expect(usesClientNavigation("/example/")).toBe(true);
    expect(usesClientNavigation("/example/audit/?tab=coverage")).toBe(true);
  });

  it("is false for a place on a page, here or on another page of the site", () => {
    expect(usesClientNavigation("#scan-url")).toBe(false);
    expect(usesClientNavigation("/#scan-url")).toBe(false);
    expect(usesClientNavigation("/#faq-heading")).toBe(false);
    expect(usesClientNavigation("/example/audit/?tab=failed#finding-x")).toBe(false);
  });

  it("is false for another site, a query alone and other schemes", () => {
    expect(usesClientNavigation("https://www.w3.org/WAI/")).toBe(false);
    expect(usesClientNavigation("//example.com/")).toBe(false);
    expect(usesClientNavigation("?tab=failed")).toBe(false);
    expect(usesClientNavigation("mailto:someone@example.com")).toBe(false);
  });
});

describe("isPlainClick", () => {
  const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  it("is true for a left click with no key held", () => {
    expect(isPlainClick(plain)).toBe(true);
  });

  it("is false for a middle click or any modifier key, which open a new tab or window", () => {
    expect(isPlainClick({ ...plain, button: 1 })).toBe(false);
    expect(isPlainClick({ ...plain, metaKey: true })).toBe(false);
    expect(isPlainClick({ ...plain, ctrlKey: true })).toBe(false);
    expect(isPlainClick({ ...plain, shiftKey: true })).toBe(false);
    expect(isPlainClick({ ...plain, altKey: true })).toBe(false);
  });
});

describe("scan, report and check addresses", () => {
  it("puts the id in the query, escaped, on the static pages that read it", () => {
    expect(scanHref("abc")).toBe("/scan/?id=abc");
    expect(permalinkHref("abc")).toBe("/r/?id=abc");
    expect(checkHref("abc")).toBe("/check/?id=abc");
    expect(checkHref("a/b?c&d")).toBe("/check/?id=a%2Fb%3Fc%26d");
  });

  it("opens a report's permalink on a tab when given one", () => {
    expect(permalinkHref("a b", "fix-first")).toBe("/r/?id=a%20b&tab=fix-first");
    expect(permalinkHref("abc", "failed")).toBe("/r/?id=abc&tab=failed");
  });
});
