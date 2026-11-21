import { describe, expect, it } from "vitest";
import { describeColour, formatRatio, formatScanDate } from "@/lib/words";

describe("formatRatio", () => {
  it("rounds down, never up", () => {
    expect(formatRatio(6.999)).toBe("6.99:1");
    expect(formatRatio(4.478089453577214)).toBe("4.47:1");
    expect(formatRatio(7.004729208035935)).toBe("7.00:1");
  });

  it("isn't thrown by binary rounding error", () => {
    // 4.35 * 100 is 434.99999999999994 in floating point.
    expect(formatRatio(4.35)).toBe("4.35:1");
    expect(formatRatio(21)).toBe("21.00:1");
  });
});

describe("describeColour", () => {
  it("writes an 8-digit hex's alpha as an opacity", () => {
    expect(describeColour("#00000033")).toBe("#000000 at opacity 0.20");
    expect(describeColour("#ffffff80")).toBe("#ffffff at opacity 0.50");
    expect(describeColour("#9397ab")).toBe("#9397ab");
  });
});

describe("formatScanDate", () => {
  it("writes the time in UTC, the same everywhere", () => {
    expect(formatScanDate("2026-11-21T21:35:54.020155900Z")).toBe("21 November 2026, 21:35 UTC");
    expect(formatScanDate("2026-01-02T03:04:05Z")).toBe("2 January 2026, 03:04 UTC");
  });

  it("shows a time it can't read as it was given", () => {
    expect(formatScanDate("yesterday")).toBe("yesterday");
  });
});
