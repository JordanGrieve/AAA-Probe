// Colours as the report writes them (hex): reading them, how light they are, and a rough
// everyday name. No WCAG rules here, and no sentences: lib/words.ts writes colours for people
// (colourWords) and for developers (colourCode) from these. Tested in tests/unit/colour.test.ts.

/** An alpha this close to 1 is drawn as solid. */
export const OPAQUE = 0.995;

export interface HexColour {
  /** The colour without its alpha, as "#rrggbb", lower case. */
  hex: string;
  r: number;
  g: number;
  b: number;
  /** 0 to 1. */
  alpha: number;
}

/** "#rgb", "#rgba", "#rrggbb" or "#rrggbbaa", or null for anything else. */
export function parseHexColour(text: string): HexColour | null {
  const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text.trim());
  if (match === null) return null;
  let digits = (match[1] ?? "").toLowerCase();
  if (digits.length <= 4) {
    digits = [...digits].map((d) => d + d).join("");
  }
  const byte = (i: number) => parseInt(digits.slice(i, i + 2), 16);
  return {
    hex: `#${digits.slice(0, 6)}`,
    r: byte(0),
    g: byte(2),
    b: byte(4),
    alpha: digits.length === 8 ? byte(6) / 255 : 1,
  };
}

/** Hue, saturation and lightness (HSL, each 0 to 1 except hue in degrees): enough to name a colour. */
function hsl({ r, g, b }: HexColour): { h: number; s: number; l: number } {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rr) h = ((gg - bb) / d + 6) % 6;
  else if (max === gg) h = (bb - rr) / d + 2;
  else h = (rr - gg) / d + 4;
  return { h: h * 60, s, l };
}

const HUES: [upTo: number, name: string][] = [
  [15, "red"],
  [45, "orange"],
  [70, "yellow"],
  [165, "green"],
  [195, "teal"],
  [240, "blue"],
  [275, "violet"],
  [300, "purple"],
  [340, "pink"],
  [360, "red"],
];

/**
 * A rough everyday name for a colour, from its hue, saturation and lightness: "blue-grey",
 * "very dark blue-grey", "white". `short` leaves out how light or dark it is ("blue-grey").
 * Alpha is ignored here; colourWords (lib/words.ts) says it. Null when the text isn't a hex colour.
 */
export function colourName(hex: string, short = false): string | null {
  const colour = parseHexColour(hex);
  if (colour === null) return null;
  const { h, s, l } = hsl(colour);
  if (l <= 0.06) return "black";
  if (l >= 0.97) return "white";
  if (s < 0.1) {
    if (short) return "grey";
    if (l < 0.2) return "very dark grey";
    if (l < 0.38) return "dark grey";
    if (l < 0.68) return "grey";
    if (l < 0.85) return "light grey";
    return "very light grey";
  }
  let hue = HUES.find(([upTo]) => h < upTo)?.[1] ?? "red";
  if (hue === "orange" && l < 0.4) hue = "brown";
  const base = s < 0.3 ? `${hue}-grey` : hue;
  if (short) return base;
  if (l < 0.2) return `very dark ${base}`;
  if (l < 0.38) return `dark ${base}`;
  if (l >= 0.85) return `very light ${base}`;
  if (l >= 0.68) return `light ${base}`;
  return base;
}

/** Whether `to` is lighter than `from` (HSL lightness), for "Lighten" or "Darken"; null if either isn't a colour or they are as light. */
export function lighter(from: string, to: string): boolean | null {
  const a = parseHexColour(from);
  const b = parseHexColour(to);
  if (a === null || b === null) return null;
  const la = hsl(a).l;
  const lb = hsl(b).l;
  return la === lb ? null : lb > la;
}
