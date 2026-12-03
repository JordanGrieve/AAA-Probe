// The contrast ratios written beside the colours in tokens.css (STANDARDS.md: "the ratios are
// written beside each colour") are the colours' real ratios, so they can't drift when a colour
// changes. A ratio is written cut, not rounded, to one decimal, so none reads higher than it is:
// 4.48 is "4.4", never "4.5". Each is written one of two ways:
//   --color-text: #111827; /* 17.7:1 on white, 16.4:1 on --color-bg */   (this colour on another)
//   --color-pressed: #dde1ea; /* --color-text on it 13.5:1 */            (another colour on this one)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseHexColour } from "../../src/lib/colour";
import { channelLuminance, luminanceContrast } from "../contrast";

const TOKENS = readFileSync(resolve(__dirname, "../../src/app/tokens.css"), "utf8");

/** Each custom property's value, and the comment after it on its line (or ""). */
function declarations(css: string): Map<string, { value: string; comment: string }> {
  const found = new Map<string, { value: string; comment: string }>();
  for (const match of css.matchAll(/^\s*(--[\w-]+):\s*([^;]+);[ \t]*(?:\/\*(.*?)\*\/)?[ \t]*$/gm)) {
    found.set(match[1]!, { value: match[2]!.trim(), comment: (match[3] ?? "").trim() });
  }
  return found;
}

const TOKEN = declarations(TOKENS);

/** A colour token's hex, following var(--…) to the colour it names; "white" is #ffffff. */
function hexOf(name: string): string {
  if (name === "white") return "#ffffff";
  const value = TOKEN.get(name)?.value;
  expect(value, `${name} in tokens.css`).toBeDefined();
  const named = /^var\((--[\w-]+)\)$/.exec(value!);
  return named === null ? value! : hexOf(named[1]!);
}

function ratio(ink: string, ground: string): number {
  const [a, b] = [hexOf(ink), hexOf(ground)].map((hex) => {
    const colour = parseHexColour(hex);
    expect(colour, `${hex} is a hex colour`).not.toBeNull();
    return channelLuminance(colour!.r, colour!.g, colour!.b);
  });
  return luminanceContrast(a!, b!);
}

/** A ratio as tokens.css writes it: cut to one decimal. */
const cut = (value: number) => Math.floor(value * 10) / 10;

interface Claim {
  ink: string;
  ground: string;
  written: number;
}

/** The ratios a token's comment states, and any ratio in it that isn't in one of the two forms. */
function claims(token: string, comment: string): { claims: Claim[]; unread: string[] } {
  const found: Claim[] = [];
  let rest = comment;
  for (const match of comment.matchAll(/(\d+(?:\.\d+)?):1 on (white|--[\w-]+)/g)) {
    found.push({ ink: token, ground: match[2]!, written: Number(match[1]) });
    rest = rest.replace(match[0], "");
  }
  for (const match of comment.matchAll(/(white|--[\w-]+) on it (\d+(?:\.\d+)?):1/g)) {
    found.push({ ink: match[1]!, ground: token, written: Number(match[2]) });
    rest = rest.replace(match[0], "");
  }
  return { claims: found, unread: rest.match(/\d+(?:\.\d+)?:1/g) ?? [] };
}

const COLOURS = [...TOKEN].filter(([, { comment }]) => /\d:1/.test(comment));

describe("tokens.css", () => {
  it("writes ratios beside its colours", () => {
    expect(COLOURS.length).toBeGreaterThan(10);
  });

  for (const [token, { comment }] of COLOURS) {
    it(`${token}: every ratio written beside it is its real one, cut to one decimal`, () => {
      const read = claims(token, comment);
      expect(read.unread, `ratios not written as "R:1 on X" or "X on it R:1" in: ${comment}`).toEqual([]);
      expect(read.claims.length).toBeGreaterThan(0);
      for (const { ink, ground, written } of read.claims) {
        const real = ratio(ink, ground);
        expect(written, `${ink} on ${ground} is ${real.toFixed(3)}:1`).toBe(cut(real));
      }
    });
  }

  it("cuts a ratio rather than rounding it up past a limit", () => {
    expect(cut(4.477)).toBe(4.4);
    expect(cut(9.933)).toBe(9.9);
    expect(cut(9.04)).toBe(9);
  });
});
