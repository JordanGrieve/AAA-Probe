// The site's footer (design 1): what Probe is, its links in two groups (folded on a
// phone, FooterGroup), then a bar with the notice and the privacy promise. No links into the GitHub repository while it is private: a
// visitor would get GitHub's 404. The links to the home page's sections (/#…) are plain links
// (SiteLink), so following one takes the keyboard to the section, not only the view.
import { EXAMPLE_PATH } from "@/lib/links";
import { OVERLAYS_PATH, PRIVACY_PATH, SITE_NAME, STATEMENT_PATH, WORDS_PATH } from "@/lib/site";
import { TURNSTILE_SITE_KEY } from "@/lib/turnstile";
import { privacyText } from "@/lib/words";
import { BrandMark } from "./BrandMark";
import { FooterGroup } from "./FooterGroup";
import { FooterLinkTo } from "./FooterLinkTo";

interface FooterLink {
  href: string;
  label: string;
}

function Group({ title, links }: { title: string; links: FooterLink[] }) {
  return (
    <FooterGroup title={title}>
      {links.map((link) => (
        <li key={link.href}>
          <FooterLinkTo href={link.href}>{link.label}</FooterLinkTo>
        </li>
      ))}
    </FooterGroup>
  );
}

export function SiteFooter({ scanOn }: { scanOn: boolean }) {
  const use: FooterLink[] = [
    ...(scanOn ? [{ href: "/#scan-url", label: "Scan a page" }] : []),
    { href: EXAMPLE_PATH, label: "Example report" },
  ];
  const about: FooterLink[] = [
    { href: "/#how-it-works", label: "What a report tells you" },
    { href: "/#limits-heading", label: "What a person checks" },
    { href: "/#faq-heading", label: "Questions" },
    { href: OVERLAYS_PATH, label: "Why not an overlay" },
    { href: WORDS_PATH, label: "Words we use" },
    { href: PRIVACY_PATH, label: "Privacy" },
    { href: STATEMENT_PATH, label: "Accessibility statement" },
  ];
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="footer-top">
          <div className="footer-about">
            <p className="footer-brand">
              <BrandMark />
              <span className="brand-name">{SITE_NAME}</span>
            </p>
            <p className="footer-blurb">
              Measures a page against WCAG 2.2 at levels A, AA and AAA, checks every fix in the page before suggesting
              it, and lists what still needs a person.
            </p>
          </div>
          <nav className="footer-groups" aria-label="Footer">
            <Group title={`Use ${SITE_NAME}`} links={use} />
            <Group title="About" links={about} />
          </nav>
        </div>
        <div className="footer-bar">
          {/* Straight apostrophe: the wording check allows exactly the report's own notice. */}
          <p className="footer-notice">
            {"An automated scan can't show a page is accessible. It shows what was measured."}
          </p>
          <p className="footer-privacy">{privacyText(scanOn, TURNSTILE_SITE_KEY !== null)}</p>
        </div>
      </div>
    </footer>
  );
}
