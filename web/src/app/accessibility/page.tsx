import type { Metadata } from "next";
import { RuledRows, type RuledRow } from "@/components/RuledRows";
import { ButtonLink } from "@/components/ui/Button";
import { SiteLink } from "@/components/ui/SiteLink";
import { PRIVACY_CONTACT, RUN_BY } from "@/lib/privacy";
import { OVERLAYS_PATH, SITE_NAME, STATEMENT_PATH, WORDS_PATH, pageMetadata } from "@/lib/site";
import { SCREEN_READER_RUN, STATEMENT_PREPARED_TEXT } from "@/lib/statement";

export const metadata: Metadata = pageMetadata({
  path: STATEMENT_PATH,
  title: `Accessibility statement for ${SITE_NAME}`,
  absoluteTitle: true,
  description: `What ${SITE_NAME} has done so that everyone can use this website, what still isn’t right, how it is tested, and how to get help.`,
});

const DONE: RuledRow[] = [
  {
    title: "Using a keyboard",
    detail:
      "Tab reaches every link and button, in the order they appear, and nothing traps you. A thick outline shows where you are, and the header never covers it. The first Tab stop skips to the page’s main heading.",
  },
  {
    title: "Using a screen reader",
    detail:
      "Headings, menus, lists and tables are marked up as what they are. A scan’s progress, a filter’s new count and “Copied” are read out without moving you from where you are.",
  },
  {
    title: "Seeing and reading",
    detail:
      "Text has a contrast of at least 7:1 with what is behind it, or 4.5:1 when it is large. Results such as “Failed” are said in words, never by colour alone. Lines of text are kept short.",
  },
  {
    title: "Zooming in",
    detail:
      "You can zoom in four times, or make your browser’s text twice as big, and the words still fit the window. Wide code may scroll sideways in its own box.",
  },
  {
    title: "Touch",
    detail: "On a phone, every link and button is at least 44 pixels tall to tap, including links in a sentence.",
  },
  {
    title: "Voice control",
    detail: "The name of each button and link includes the words you see on it, so you can say those words to use it.",
  },
  {
    title: "Movement",
    detail:
      "There is no video or sound. If your device is set to reduce motion, the site’s own animations are switched off.",
  },
  {
    title: "No accessibility widget",
    detail:
      "We don’t add an overlay or widget. They change what one browser shows, not the code that screen readers and keyboards rely on.",
    link: { href: OVERLAYS_PATH, words: "Why we don’t recommend overlays" },
  },
];

const NOT_RIGHT: RuledRow[] = [
  {
    title: "Not tested with disabled people",
    detail:
      "Nobody who relies on assistive technology every day has tested the site for us yet, and it hasn’t had an independent audit.",
  },
  {
    title: "Screen readers we haven’t tried",
    detail: `We have only tested with ${SCREEN_READER_RUN.reader} on Windows. We haven’t tested with VoiceOver on a Mac, iPhone or iPad, TalkBack on Android, JAWS or Narrator.`,
  },
  {
    title: "Browsers we haven’t tested",
    detail: "Our tests run in Chromium, which Chrome and Edge are built on. We haven’t run them in Safari or Firefox.",
  },
  {
    title: "Some things are read twice",
    detail:
      "NVDA reads the name of a section and then its heading, which is the same words. It can also read a problem with the address you typed twice.",
  },
  {
    title: "Opening a link to a scan that failed",
    detail:
      "A screen reader may start reading the page before the result has loaded, so you hear that the scan failed only after the rest of the page.",
  },
  {
    title: "Pictures of the page you scanned",
    detail:
      "Each screenshot has a short description of what it is a picture of, not of everything in it. The problems we found are written out as text.",
  },
  {
    title: "Reports on pages in other languages",
    detail:
      "Words copied from the scanned page aren’t marked with their language, so a screen reader may read them with an English voice.",
  },
  {
    title: "Colour samples",
    detail:
      "Some samples in reports, and in the demo on the home page, are hard to read on purpose, to show a problem. The contrast ratio is always written beside them.",
  },
  {
    title: "No dark version",
    detail: "The site is light only, so choosing dark mode on your device doesn’t change it.",
  },
  {
    title: "Reports saved as PDF",
    detail: "We haven’t checked how a saved PDF works with a screen reader. The web page is the better version to use.",
  },
  {
    title: "Checks run by other companies",
    detail:
      "Cloudflare checks that a person is starting a scan and may ask you to tick a box. Vercel, which hosts the site, may show a short check before a page opens. We haven’t tested either with a screen reader, and we don’t control how they are built.",
  },
];

const TESTING: RuledRow[] = [
  {
    title: "Our own scanner",
    detail: `Before each release, ${SITE_NAME} scans its own pages at Level AAA. If it finds a failure, the release stops until it is fixed.`,
  },
  {
    title: "Keyboard, zoom and contrast tests",
    detail:
      "Automated tests press Tab through each kind of page, forwards and back, and check it zoomed in, with larger text and with text spaced out. They also check how the site looks with Windows contrast themes, by imitating one.",
  },
  {
    title: "A screen reader",
    detail: `We last went through the site with ${SCREEN_READER_RUN.reader} on ${SCREEN_READER_RUN.system} on ${SCREEN_READER_RUN.date}. A script worked the pages and we read a record of what ${SCREEN_READER_RUN.reader} said, so nobody has yet judged how it sounds by listening.`,
  },
];

const SETTINGS: RuledRow[] = [
  { title: "Zoom in on a computer", detail: "Press Ctrl and + on Windows, or Cmd and + on a Mac." },
  { title: "Larger text in Chrome on a computer", detail: "Settings, Appearance, Font size." },
  { title: "Safari on a Mac", detail: "Settings, Websites, Page Zoom." },
  { title: "Safari on an iPhone or iPad", detail: "Settings, Apps, Safari, Page Zoom." },
  { title: "Chrome on Android", detail: "More, Settings, Accessibility, Default zoom." },
  {
    title: "Step-by-step guides",
    detail: "Menu names can vary between versions. AbilityNet explains the settings on most devices.",
    link: { href: "https://mcmw.abilitynet.org.uk/", words: "AbilityNet’s My Computer My Way" },
  },
];

function Email() {
  return <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>;
}

// Only what the code, the tests or SCREEN-READER.md shows (Jordan, 23 December 2026: "what's true
// on our site"). A gap that is fixed comes off "What still isn't right", and one that is found goes
// on it, with the date. Wording as HANDOFF §10: a target is named, never a claim to have met it.
export default function AccessibilityStatement() {
  return (
    <article aria-labelledby="statement-heading">
      <header className="hero">
        <div className="container">
          <h1 id="statement-heading" className="hero-heading" data-lift>
            Accessibility statement
          </h1>
          <p className="band-lead" data-lift>
            We want everyone to be able to use {SITE_NAME}. This is what we&rsquo;ve done so far, what still isn&rsquo;t
            right, and how to get help. It covers this website, www.wcagchecker.dev, not the pages it scans.
          </p>
          <p className="article-meta" data-lift>
            Prepared on {STATEMENT_PREPARED_TEXT}.
          </p>
        </div>
      </header>

      <section className="band band-soft" aria-labelledby="help-heading">
        <div className="container split">
          <h2 id="help-heading" data-lift>
            If you need help right now
          </h2>
          <div>
            <p className="band-lead">
              If part of this site is stopping you, we&rsquo;re sorry. You shouldn&rsquo;t have to wait for us to fix
              it.
            </p>
            <p className="band-lead">
              Email <Email /> and tell us what you were trying to do. If you can&rsquo;t use a report, send its link and
              we&rsquo;ll help you get what you need from it. You don&rsquo;t have to tell us about your disability or
              health.
            </p>
          </div>
        </div>
      </section>

      <section className="band" aria-labelledby="standard-heading">
        <div className="container split">
          <h2 id="standard-heading" data-lift>
            Our standard
          </h2>
          <div>
            <p className="band-lead">
              We build and test this site against the Web Content Accessibility Guidelines (WCAG) 2.2 at Level AAA, the
              highest level. That is our target, not a claim that we meet all of it. The gaps we know about are listed
              below.
            </p>
            <p>
              <SiteLink href={WORDS_PATH} className="target-link">
                What WCAG, AAA and our other words mean
              </SiteLink>
            </p>
          </div>
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="done-heading">
        <div className="container split">
          <h2 id="done-heading" data-lift>
            What we&rsquo;ve done
          </h2>
          <RuledRows rows={DONE} />
        </div>
      </section>

      <section className="band" aria-labelledby="not-right-heading">
        <div className="container split">
          <h2 id="not-right-heading" data-lift>
            What still isn&rsquo;t right
          </h2>
          <RuledRows rows={NOT_RIGHT} />
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="testing-heading">
        <div className="container split">
          <div data-lift>
            <h2 id="testing-heading">How we test</h2>
            {/* Straight apostrophe: the wording check allows exactly the report's own notice. */}
            <p className="band-lead">
              {"An automated scan can't show a page is accessible."} It finds only some problems, and most of our
              testing so far is automated.
            </p>
          </div>
          <RuledRows rows={TESTING} />
        </div>
      </section>

      <section className="band" aria-labelledby="settings-heading">
        <div className="container split">
          <h2 id="settings-heading" data-lift>
            Changing how the site looks
          </h2>
          <RuledRows rows={SETTINGS} />
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="about-heading">
        <div className="container split">
          <h2 id="about-heading" data-lift>
            About this statement
          </h2>
          <p className="band-lead">
            {SITE_NAME} is run by {RUN_BY}, in the United Kingdom. We&rsquo;ll review this statement at least every 12
            months, and when we make major changes to the site.
          </p>
        </div>
      </section>

      <section className="band band-deep band-call" aria-labelledby="tell-heading">
        <div className="container">
          <div>
            <h2 id="tell-heading">Tell us if something isn&rsquo;t working</h2>
            <p className="band-lead">
              If you can, say which page you were on, what you were trying to do, and the device or assistive technology
              you use, if you&rsquo;re happy to share it. We&rsquo;ll reply as quickly as we can.
            </p>
          </div>
          <ButtonLink size="large" className="wide-on-phone" href={`mailto:${PRIVACY_CONTACT}`}>
            Email {PRIVACY_CONTACT}
          </ButtonLink>
        </div>
      </section>
    </article>
  );
}
