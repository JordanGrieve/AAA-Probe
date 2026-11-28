// A finding's element in plain words, for people who don't read CSS selectors: 'link “Read
// more”', 'paragraph “Work” in footer', 'image with no text alternative, inside a frame'.
// Worked out from what the report already has: the selector, the HTML axe-core gives, and the
// text Probe measured. Nothing is looked up in the page. The selector and HTML stay available
// behind "Show code" for developers. Tested in tests/unit/element.test.ts.
import { truncate } from "./words";

export interface ElementFacts {
  selector: string;
  /** The element's HTML from axe-core or Probe's keyboard and voice checks ("" or undefined when there is none). */
  html?: string;
  /** Which check gave the HTML (rule findings): axe-core, or Probe's keyboard or voice check. */
  probe?: string;
  /** The text Probe measured (contrast findings). */
  text?: string;
}

/** Longest name quoted before it is cut. */
export const NAME_LENGTH = 40;

const HEADING = /^h([1-6])$/;

/** What each tag is called, for the tags people meet. */
const NOUNS: Record<string, string> = {
  a: "link",
  button: "button",
  p: "paragraph",
  img: "image",
  svg: "graphic",
  select: "drop-down list",
  textarea: "text area",
  li: "list item",
  ul: "list",
  ol: "list",
  dl: "list",
  dt: "term",
  dd: "description",
  span: "text",
  strong: "text",
  b: "text",
  em: "text",
  i: "text",
  small: "text",
  sup: "text",
  sub: "text",
  mark: "text",
  abbr: "abbreviation",
  time: "date",
  code: "code",
  pre: "code",
  blockquote: "quote",
  q: "quote",
  cite: "citation",
  figcaption: "caption",
  caption: "table caption",
  label: "label",
  legend: "group label",
  td: "table cell",
  th: "table header cell",
  table: "table",
  div: "block",
  section: "section",
  article: "article",
  nav: "navigation",
  header: "header",
  footer: "footer",
  main: "main area",
  aside: "sidebar",
  form: "form",
  iframe: "frame",
  frame: "frame",
  video: "video",
  audio: "audio",
  canvas: "drawing",
  summary: "summary",
  details: "disclosure",
  dialog: "dialog",
  option: "option",
};

const INPUT_NOUNS: Record<string, string> = {
  checkbox: "checkbox",
  radio: "radio button",
  submit: "button",
  button: "button",
  reset: "button",
  image: "image button",
  range: "slider",
  file: "file picker",
  color: "colour picker",
  date: "date field",
};

const ROLE_NOUNS: Record<string, string> = {
  button: "button",
  link: "link",
  img: "image",
  checkbox: "checkbox",
  radio: "radio button",
  tab: "tab",
  menuitem: "menu item",
  textbox: "text field",
  switch: "switch",
  slider: "slider",
  navigation: "navigation",
  dialog: "dialog",
};

/** Containers worth naming after "in": the nearest one wins. */
const CONTAINERS: Record<string, string> = {
  a: "a link",
  button: "a button",
  label: "a label",
  nav: "navigation",
  header: "header",
  footer: "footer",
  aside: "sidebar",
  form: "a form",
  dialog: "a dialog",
  table: "a table",
  figure: "a figure",
};

/** Things that need a name; said "with no text" when the HTML gives them none. */
const NEEDS_NAME: Record<string, string> = {
  link: "with no text",
  button: "with no text",
  image: "with no text alternative",
  "image button": "with no text alternative",
};

/**
 * A selector split into its compound parts, outermost first, ignoring combinators. Brackets,
 * parentheses and quotes are kept whole, so `a[title="a > b"]` stays one part.
 */
export function selectorParts(selector: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote: string | null = null;
  for (const char of selector) {
    if (quote !== null) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === "[" || char === "(") {
      depth++;
      current += char;
    } else if (char === "]" || char === ")") {
      depth = Math.max(0, depth - 1);
      current += char;
    } else if (depth === 0 && (char === ">" || char === "+" || char === "~" || /\s/.test(char))) {
      if (current !== "") parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current !== "") parts.push(current);
  return parts;
}

/** The tag a compound selector part names ("p" in "p:nth-of-type(2)"), or null ("#grey"). */
function tagOf(part: string): string | null {
  const match = /^[a-z][a-z0-9-]*/i.exec(part);
  return match === null ? null : match[0].toLowerCase();
}

interface StartTag {
  tag: string;
  attributes: Map<string, string>;
  text: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };

function decode(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name: string) => ENTITIES[name] ?? "");
}

/** The element's tag, attributes and text, from axe-core's HTML of it. */
function parseHtml(html: string): StartTag | null {
  const start = /^\s*<([a-z][a-z0-9-]*)([^>]*)>/i.exec(html);
  if (start === null) return null;
  const attributes = new Map<string, string>();
  const pattern = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  for (const match of (start[2] ?? "").matchAll(pattern)) {
    const name = (match[1] ?? "").toLowerCase();
    attributes.set(name, decode(match[2] ?? match[3] ?? match[4] ?? ""));
  }
  const text = decode(html.slice(start[0].length).replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  return { tag: (start[1] ?? "").toLowerCase(), attributes, text };
}

/** What the element is called: "link", "heading level 2", "text field". */
export function elementNoun(facts: ElementFacts): string {
  const parts = selectorParts(lastFrame(facts.selector));
  const parsed = facts.html === undefined || facts.html === "" ? null : parseHtml(facts.html);
  const tag = parsed?.tag ?? tagOf(parts[parts.length - 1] ?? "");
  const role = parsed?.attributes.get("role")?.trim().toLowerCase();
  if (role === "heading") {
    const level = parsed?.attributes.get("aria-level");
    return level !== undefined && /^[1-6]$/.test(level) ? `heading level ${level}` : "heading";
  }
  if (role !== undefined && ROLE_NOUNS[role] !== undefined) return ROLE_NOUNS[role];
  if (tag === null) return facts.text !== undefined && facts.text.trim() !== "" ? "text" : "element";
  const heading = HEADING.exec(tag);
  if (heading !== null) return `heading level ${heading[1]}`;
  if (tag === "input") {
    const type = parsed?.attributes.get("type")?.toLowerCase() ?? "text";
    return INPUT_NOUNS[type] ?? "text field";
  }
  return NOUNS[tag] ?? `${tag} element`;
}

/** The part of the selector inside the last frame or shadow root (">>>" crosses into one). */
function lastFrame(selector: string): string {
  const pieces = selector.split(">>>");
  return (pieces[pieces.length - 1] ?? selector).trim();
}

/** The element's name, as a screen reader would likely give it, from what the report has, or "". */
function nameOf(facts: ElementFacts, parsed: StartTag | null): string {
  const attribute = (name: string) => parsed?.attributes.get(name)?.trim() ?? "";
  const candidates = [
    attribute("aria-label"),
    parsed?.tag === "img" || parsed?.attributes.get("type") === "image" ? attribute("alt") : "",
    parsed?.text ?? "",
    facts.text?.trim() ?? "",
    parsed?.tag === "input" ? attribute("value") : "",
    attribute("title"),
  ];
  return candidates.find((c) => c !== "") ?? "";
}

/**
 * The element in plain words: what it is, its text in quotes, and the nearest container worth
 * naming. "link “Read more”", "paragraph “Work” in footer", "button with no text", "image with
 * no text alternative, inside a frame".
 */
export function describeElement(facts: ElementFacts): string {
  const parsed = facts.html === undefined || facts.html === "" ? null : parseHtml(facts.html);
  const noun = elementNoun(facts);
  const name = nameOf(facts, parsed);
  let words = noun;
  if (name !== "") {
    words += ` “${truncate(name, NAME_LENGTH)}”`;
  } else if (parsed !== null && NEEDS_NAME[noun] !== undefined) {
    words += ` ${NEEDS_NAME[noun]}`;
  }
  const ancestors = selectorParts(lastFrame(facts.selector)).slice(0, -1);
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const container = CONTAINERS[tagOf(ancestors[i] ?? "") ?? ""];
    if (container !== undefined) {
      words += ` in ${container}`;
      break;
    }
  }
  if (facts.selector.includes(">>>")) words += ", inside a frame";
  return words;
}

/** A noun's plural, for counts such as "2 images" or "3 pieces of text". */
export function pluralNoun(noun: string): string {
  if (noun === "text") return "pieces of text";
  if (noun === "code") return "pieces of code";
  if (noun.startsWith("heading")) return "headings";
  if (noun === "radio button" || noun.endsWith("button")) return `${noun}s`;
  if (noun.endsWith("s")) return noun;
  return `${noun}s`;
}

/** "2 images and 1 button": how many of each kind, most first, for a group's elements. */
export function elementCounts(list: ElementFacts[]): string {
  const counts = new Map<string, number>();
  for (const facts of list) {
    const noun = elementNoun(facts);
    counts.set(noun, (counts.get(noun) ?? 0) + 1);
  }
  const phrases = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([noun, n]) => `${n} ${n === 1 ? noun : pluralNoun(noun)}`);
  const last = phrases.pop();
  if (last === undefined) return "";
  return phrases.length === 0 ? last : `${phrases.join(", ")} and ${last}`;
}
