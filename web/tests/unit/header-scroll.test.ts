import { describe, expect, it } from "vitest";
import { SCROLL_SLACK, headerHidden } from "@/components/HeaderScroll";

const header = 64;

describe("headerHidden", () => {
  it("shows the header at the top of the page, however the page moved", () => {
    expect(headerHidden(0, 40, header)).toBe(false);
    expect(headerHidden(500, header, header)).toBe(false);
  });

  it("hides it on a scroll down past the slack, and shows it on a scroll up past it", () => {
    expect(headerHidden(400, 400 + SCROLL_SLACK + 1, header)).toBe(true);
    expect(headerHidden(400, 400 - SCROLL_SLACK - 1, header)).toBe(false);
  });

  it("leaves it as it is for a small move either way", () => {
    expect(headerHidden(400, 400 + SCROLL_SLACK, header)).toBeNull();
    expect(headerHidden(400, 400 - SCROLL_SLACK, header)).toBeNull();
    expect(headerHidden(400, 400, header)).toBeNull();
  });
});
