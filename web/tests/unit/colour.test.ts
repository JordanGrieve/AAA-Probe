import { describe, expect, it } from "vitest";
import { colourName, lighter, parseHexColour } from "@/lib/colour";

describe("parseHexColour", () => {
  it("reads 3, 4, 6 and 8 digits, and nothing else", () => {
    expect(parseHexColour("#FFF")).toEqual({ hex: "#ffffff", r: 255, g: 255, b: 255, alpha: 1 });
    expect(parseHexColour("#0008")?.alpha).toBeCloseTo(0x88 / 255, 5);
    expect(parseHexColour("#9397ab")).toEqual({ hex: "#9397ab", r: 0x93, g: 0x97, b: 0xab, alpha: 1 });
    expect(parseHexColour("#ffffff7e")?.alpha).toBeCloseTo(126 / 255, 5);
    for (const bad of ["", "#12", "#12345", "9397ab", "rgb(1, 2, 3)", "#ggg"]) {
      expect(parseHexColour(bad), bad).toBeNull();
    }
  });
});

describe("colourName", () => {
  it("names greys by how light they are, and black and white", () => {
    expect(colourName("#000000")).toBe("black");
    expect(colourName("#ffffff")).toBe("white");
    expect(colourName("#777777")).toBe("grey");
    expect(colourName("#333333")).toBe("dark grey");
    expect(colourName("#bbbbbb")).toBe("light grey");
    expect(colourName("#eeeeee")).toBe("very light grey");
  });

  it("names colours by hue, with how light or dark and how greyish they are", () => {
    expect(colourName("#ff0000")).toBe("red");
    expect(colourName("#9397ab")).toBe("blue-grey");
    expect(colourName("#151825")).toBe("very dark blue-grey");
    expect(colourName("#3730a3")).toBe("violet");
    expect(colourName("#00407a")).toBe("dark blue");
    expect(colourName("#7a3d00")).toBe("dark brown");
    expect(colourName("#9184d9")).toBe("light violet");
  });

  it("leaves out the lightness when asked for a short name", () => {
    expect(colourName("#151825", true)).toBe("blue-grey");
    expect(colourName("#333333", true)).toBe("grey");
    expect(colourName("#ffffff", true)).toBe("white");
  });
});

describe("lighter", () => {
  it("says whether the second colour is lighter than the first, by HSL lightness", () => {
    expect(lighter("#333333", "#777777")).toBe(true);
    expect(lighter("#777777", "#333333")).toBe(false);
  });

  it("has no answer for colours as light as each other, or for text that isn't a colour", () => {
    expect(lighter("#777777", "#777777")).toBeNull();
    expect(lighter("#777777", "grey")).toBeNull();
  });
});
