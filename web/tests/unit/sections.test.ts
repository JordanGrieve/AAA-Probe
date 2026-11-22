import { describe, expect, it } from "vitest";
import { READING_LINE, sectionOnScreen } from "@/lib/sections";

const height = 1000;
const line = height * READING_LINE;
const tops = (overview: number) => [
  { id: "report-heading", top: overview },
  { id: "fix-first-heading", top: overview + 800 },
  { id: "findings-heading", top: overview + 1600 },
  { id: "coverage-heading", top: overview + 3000 },
];

describe("sectionOnScreen", () => {
  it("is the overview at the top of the report, not the findings", () => {
    expect(sectionOnScreen(tops(120), height, false)).toBe("report-heading");
  });

  it("is the overview before its heading reaches the reading line", () => {
    expect(sectionOnScreen(tops(line + 50), height, false)).toBe("report-heading");
  });

  it("is the last heading at or above the reading line", () => {
    expect(sectionOnScreen(tops(line - 800), height, false)).toBe("fix-first-heading");
    expect(sectionOnScreen(tops(line - 1700), height, false)).toBe("findings-heading");
  });

  it("is the last section when scrolled to the bottom, though its heading never reaches the line", () => {
    expect(sectionOnScreen(tops(-1900), height, false)).toBe("findings-heading");
    expect(sectionOnScreen(tops(-1900), height, true)).toBe("coverage-heading");
  });

  it("leaves out headings that aren't on the page", () => {
    expect(sectionOnScreen([{ id: "coverage-heading", top: 40 }], height, false)).toBe("coverage-heading");
    expect(sectionOnScreen([], height, false)).toBe("report-heading");
  });
});
