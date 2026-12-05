import { describe, expect, it } from "vitest";
import { isPlainClick, usesClientNavigation } from "../../src/lib/links";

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
