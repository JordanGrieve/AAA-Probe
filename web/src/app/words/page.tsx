import type { Metadata } from "next";
import { SITE_NAME, WORDS_PATH, pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: WORDS_PATH,
  title: "Accessibility words and abbreviations, explained",
  description: `What WCAG, AA and AAA, contrast ratio, alt text, landmark, reflow and the other words in a ${SITE_NAME} report mean, in plain English.`,
});

interface Word {
  word: string;
  means: string;
}

const STANDARD: Word[] = [
  {
    word: "WCAG",
    means:
      "The Web Content Accessibility Guidelines: the international standard for making web pages usable by disabled people. This site uses version 2.2.",
  },
  {
    word: "A, AA and AAA",
    means:
      "How much a WCAG rule asks. A is the least, AA is what most laws ask for, and AAA is the most. Each level includes the ones before it.",
  },
  {
    word: "Criterion",
    means: "One rule in WCAG, with a number: 1.4.3 is the one about contrast at AA. Two or more are criteria.",
  },
  { word: "W3C", means: "The World Wide Web Consortium, which publishes WCAG." },
];

const REPORT: Word[] = [
  {
    word: "Contrast ratio",
    means:
      "How far apart two colours are in lightness, from 1:1 (the same) to 21:1 (black on white). Most text needs 4.5:1 at AA and 7:1 at AAA.",
  },
  {
    word: "Failed",
    means: "Measured, and below what a WCAG criterion asks for.",
  },
  {
    word: "Needs a human",
    means: "Found by the scan, but a person has to decide whether it is a problem.",
  },
  {
    word: "Reflow",
    means:
      "A page rearranging itself to fit a narrow screen, so nobody has to scroll sideways to read it. WCAG tests it at 320 pixels wide.",
  },
  {
    word: "Focus",
    means:
      "Where the keyboard is on a page. Pressing Tab moves it, and the link or button that has it should look different.",
  },
  { word: "axe-core", means: "A free set of accessibility rules, made by Deque, that a scan runs as well as its own." },
];

const PAGE: Word[] = [
  {
    word: "Screen reader",
    means:
      "Software that reads a page aloud or sends it to a braille display, such as VoiceOver, NVDA (NonVisual Desktop Access) or JAWS (Job Access With Speech).",
  },
  {
    word: "Alt text",
    means: "The words that stand in for a picture when someone can’t see it. Short for text alternative.",
  },
  {
    word: "Landmark",
    means:
      "A part of a page marked by what it is for, such as its header, menu or main content, so people can jump to it.",
  },
  {
    word: "Overlay",
    means: "A script added to a finished site that tries to repair its accessibility problems as each page loads.",
  },
  { word: "HTML", means: "HyperText Markup Language: the code that says what is on a page." },
  { word: "CSS", means: "Cascading Style Sheets: the code that says how a page looks." },
  {
    word: "Markdown",
    means: "Plain text with simple marks for headings and lists, which coding tools read well.",
  },
  { word: "URL", means: "Uniform Resource Locator: a page’s web address." },
  {
    word: "UTC",
    means: "Coordinated Universal Time: the time zone a report’s date is in. It is the UK’s winter time.",
  },
];

const GROUPS = [
  { id: "standard", title: "The standard", words: STANDARD },
  { id: "report", title: "In a report", words: REPORT },
  { id: "page", title: "About web pages", words: PAGE },
] as const;

// Every abbreviation and unusual word the site uses, in one place the footer links to from every
// page (WCAG 3.1.3 and 3.1.4, AAA). A new one used anywhere is added here.
export default function Words() {
  return (
    <article aria-labelledby="words-heading">
      <header className="hero">
        <div className="container">
          <h1 id="words-heading" className="hero-heading" data-lift>
            The words we use, and what they mean
          </h1>
          <p className="band-lead" data-lift>
            Accessibility has a lot of jargon. Here is what the words and abbreviations on this site and in its reports
            stand for.
          </p>
        </div>
      </header>
      {GROUPS.map(({ id, title, words }, index) => (
        <section key={id} className={index === 1 ? "band band-soft" : "band"} aria-labelledby={`${id}-heading`}>
          <div className="container split">
            <h2 id={`${id}-heading`} data-lift>
              {title}
            </h2>
            <dl className="ruled words">
              {words.map(({ word, means }) => (
                <div key={word}>
                  <dt>{word}</dt>
                  <dd>{means}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ))}
    </article>
  );
}
