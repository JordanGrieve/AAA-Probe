import { describe, expect, it } from "vitest";
import { describeElement, elementCounts, elementNoun, pluralNoun, selectorParts } from "@/lib/element";
import { fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

describe("selectorParts", () => {
  it("splits on combinators, keeping brackets, parentheses and quotes whole", () => {
    expect(selectorParts("html > body > section:nth-of-type(1) > p:nth-of-type(2)")).toEqual([
      "html",
      "body",
      "section:nth-of-type(1)",
      "p:nth-of-type(2)",
    ]);
    expect(selectorParts('nav ul>li + a[title="a > b c"]')).toEqual(["nav", "ul", "li", 'a[title="a > b c"]']);
    expect(selectorParts("#grey")).toEqual(["#grey"]);
  });
});

describe("describeElement", () => {
  it("names contrast findings by their tag and the text WCAG Checker measured", () => {
    expect(describeElement({ selector: "html > body > p:nth-of-type(1)", text: "Grey 777" })).toBe(
      "paragraph “Grey 777”",
    );
    expect(describeElement({ selector: "html > body > button", text: "Disabled" })).toBe("button “Disabled”");
    expect(describeElement({ selector: "html > body > p:nth-of-type(8) > span", text: "Subtle gradient" })).toBe(
      "text “Subtle gradient”",
    );
    expect(describeElement({ selector: "main > h2.title", text: "Projects" })).toBe("heading level 2 “Projects”");
  });

  it("says which container it is in: a link, a button, or a landmark", () => {
    expect(describeElement({ selector: "body > footer > div > p", text: "Copyright 2026" })).toBe(
      "paragraph “Copyright 2026” in footer",
    );
    expect(describeElement({ selector: "header > nav > ul > li > a", text: "Portfolio" })).toBe(
      "link “Portfolio” in navigation",
    );
    expect(describeElement({ selector: "nav a.card > span", text: "Read" })).toBe("text “Read” in a link");
  });

  it("reads axe-core's HTML: the tag, its name, and when it has none", () => {
    const axe = fixtureJson("axe").axe!;
    const byRule = (rule: string) => axe.failed.find((f) => f.rule === rule)!;
    expect(describeElement(byRule("button-name"))).toBe("button with no text");
    expect(describeElement(byRule("image-alt"))).toBe("image with no text alternative");
    expect(describeElement(byRule("label"))).toBe("text field");
    expect(describeElement(axe.failed.find((f) => f.selector.includes(">>>"))!)).toBe(
      "image with no text alternative, inside a frame",
    );
    expect(describeElement(axe.needsHuman[0]!)).toBe("link “Read more”");
  });

  it("prefers aria-label and alt, decodes entities and honours a role", () => {
    expect(describeElement({ selector: "a", html: '<a href="/" aria-label="Home page"><svg></svg></a>' })).toBe(
      "link “Home page”",
    );
    expect(describeElement({ selector: "img", html: '<img src="x.png" alt="Fish &amp; chips">' })).toBe(
      "image “Fish & chips”",
    );
    expect(describeElement({ selector: "div", html: '<div role="button" tabindex="0">Open</div>' })).toBe(
      "button “Open”",
    );
    expect(describeElement({ selector: "div", html: '<div role="heading" aria-level="3">News</div>' })).toBe(
      "heading level 3 “News”",
    );
    expect(describeElement({ selector: "input", html: '<input type="checkbox" name="agree">' })).toBe("checkbox");
  });

  it("cuts long text, and calls an element with no tag in its selector by its text", () => {
    expect(describeElement({ selector: "#grey", text: "Grey 777 on white, revealed at the very bottom." })).toBe(
      "text “Grey 777 on white, revealed at the very…”",
    );
    expect(describeElement({ selector: ".x" })).toBe("element");
  });

  it("describes every finding in the example reports in words, with no verdict", () => {
    for (const name of ["audit", "axe", "fix-groups", "reveal"] as const) {
      const report = fixtureJson(name);
      const all = [
        ...report.failed,
        ...report.needsHuman,
        ...report.exempt,
        ...(report.axe?.failed ?? []),
        ...(report.axe?.needsHuman ?? []),
      ];
      expect(all.length, name).toBeGreaterThan(0);
      for (const finding of all) {
        const words = describeElement(finding);
        // Never the selector itself: that is what "Show code" is for.
        expect(words, finding.selector).not.toContain("nth-of-type");
        expect(words, finding.selector).not.toContain(">");
        expect(words, finding.selector).toMatch(/^[a-z]/);
        expect(bannedWordsIn(words, true)).toEqual([]);
      }
    }
  });
});

describe("element counts", () => {
  it("counts each kind of element, most first", () => {
    const axe = fixtureJson("axe").axe!.failed;
    expect(elementCounts(axe.filter((f) => f.rule === "image-alt"))).toBe("2 images");
    expect(elementCounts(axe)).toBe("2 images, 1 button and 1 text field");
    expect(elementNoun({ selector: "h3" })).toBe("heading level 3");
    expect(pluralNoun("heading level 3")).toBe("headings");
    expect(pluralNoun("text")).toBe("pieces of text");
  });
});
