import { describe, expect, it } from "vitest";
import { entriesFor, type DetailFinding } from "@/lib/findings";
import {
  codeBlock,
  codeSpan,
  escapeInline,
  findingMarkdown,
  findingTitle,
  githubIssue,
  urlText,
  type PageContext,
} from "@/lib/markdown";
import type { Report } from "@/lib/report";
import { FIXTURE_NAMES, fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

function contextOf(report: Report): PageContext {
  return {
    url: report.target.finalUrl,
    title: report.target.title,
    scannedAt: report.target.scannedAt,
    notice: report.notice,
  };
}

function itemOf(report: Report, predicate: (item: DetailFinding) => boolean, what: string): DetailFinding {
  const found = entriesFor(report).find((e) => predicate(e.item));
  expect(found, what).toBeDefined();
  return found!.item;
}

describe("escapeInline", () => {
  it("escapes everything that would format, link, mention or reference", () => {
    expect(
      escapeInline("*bold* _em_ `code` [link](https://x.test) ![img](y) <b>&amp; | ~~s~~ @octocat #12 :smile: $x$"),
    ).toBe(
      "\\*bold\\* \\_em\\_ \\`code\\` \\[link\\]\\(https\\://x.test\\) \\!\\[img\\]\\(y\\) \\<b\\>\\&amp; \\| \\~\\~s\\~\\~ \\@octocat \\#12 \\:smile\\: \\$x\\$",
    );
  });

  it("escapes backslashes first, so an escape can't be undone", () => {
    expect(escapeInline("\\*")).toBe("\\\\\\*");
  });

  it("keeps one line", () => {
    expect(escapeInline("a\n# heading\r\n- item")).toBe("a \\# heading - item");
  });
});

describe("codeSpan", () => {
  it("wraps plain text in single backticks", () => {
    expect(codeSpan("html > body > p")).toBe("`html > body > p`");
  });

  it("uses a longer fence than any backticks inside, padded when they touch the ends", () => {
    expect(codeSpan("a`b")).toBe("``a`b``");
    expect(codeSpan("``x")).toBe("``` ``x ```");
    expect(codeSpan("x`")).toBe("`` x` ``");
  });

  it("keeps one line", () => {
    expect(codeSpan("a\nb")).toBe("`a b`");
  });
});

describe("codeBlock", () => {
  it("fences with at least three backticks, more than any run inside", () => {
    expect(codeBlock("<p>hi</p>", "html")).toBe("```html\n<p>hi</p>\n```");
    expect(codeBlock("a ```` b")).toBe("`````\na ```` b\n`````");
  });
});

describe("urlText", () => {
  it("links plain web addresses and shows anything else as code", () => {
    expect(urlText("https://example.com/a?b=c")).toBe("<https://example.com/a?b=c>");
    expect(urlText("file:///probe/test-pages/pages/audit.html")).toBe("`file:///probe/test-pages/pages/audit.html`");
    expect(urlText("https://example.com/a>b")).toBe("`https://example.com/a>b`");
  });
});

describe("githubIssue", () => {
  it("has the title, page, selector, what's wrong, evidence, the verified fix and the notice", () => {
    const report = fixtureJson("audit");
    const item = itemOf(report, (i) => i.kind === "contrast" && i.state === "failed", "a contrast failure");
    const md = githubIssue(item, contextOf(report));
    const finding = report.failed[0]!;
    expect(md.split("\n")[0]).toBe("# Text contrast 4.47\\:1, below 4.5\\:1\\: “Grey 777”");
    expect(md).toContain("- **Page:** `file:///probe/test-pages/pages/audit.html`");
    expect(md).toContain(`- **Element:** \`${finding.selector}\``);
    expect(md).toContain(
      "## What's wrong\n\nSome text is too close in colour to what is behind it, so it is hard to read.",
    );
    expect(md).toContain("- **Contrast:** 4.47:1; required 4.5:1 (AA), 7:1 (AAA)");
    expect(md).toContain("Ground measured from pixels behind the text. Fix re-measured before showing.");
    expect(md).toContain("- AA: `color: #767676;` reaches 4.54:1");
    expect(md).toContain("- AAA: `color: #595959;` reaches 7.00:1");
    expect(md).toContain("- **Who usually fixes it:** Design");
    expect(md.trimEnd().split("\n").at(-1)).toBe(`_${escapeInline(report.notice)}_`);
  });

  it("explains a contrast review instead of giving a fix", () => {
    const report = fixtureJson("audit");
    const item = itemOf(
      report,
      (i) => i.kind === "contrast-review" && i.finding.reason === "non-uniform-ground",
      "a gradient review",
    );
    const md = githubIssue(item, contextOf(report));
    expect(md).toContain("## What to do");
    expect(md).toContain("**Why automated checks couldn't decide:** The background changes behind this text");
    expect(md).toContain("**What a person should look at:**");
    expect(md).toContain("1.05:1 at the worst pixel, 19.43:1 at the best");
    expect(md).not.toContain("## Fix");
  });

  it("gives axe-core's messages, the HTML in a code block and the rule's page", () => {
    const report = fixtureJson("axe");
    const item = itemOf(report, (i) => i.kind === "rule" && i.finding.rule === "button-name", "button-name");
    const md = githubIssue(item, contextOf(report));
    expect(md).toContain("- **axe-core rule:** `button-name` (Buttons must have discernible text), impact critical");
    expect(md).toContain("- Element does not have inner text that is visible to screen readers");
    expect(md).toContain('```html\n<button data-case="a button with no name fails button-name (4.1.2, A)"');
    expect(md).toContain("<https://dequeuniversity.com/rules/axe/4.14/button-name?application=axeAPI>");
    expect(md).toContain("guidance, not a computed fix");
  });

  it("can't be broken out of by the page's own text, selector or markup", () => {
    const report = fixtureJson("axe");
    const base = itemOf(report, (i) => i.kind === "rule", "an axe finding");
    if (base.kind !== "rule") throw new Error("expected an axe finding");
    const hostile: DetailFinding = {
      ...base,
      finding: {
        ...base.finding,
        selector: "a`b > [x](javascript:alert(1))",
        html: "```\n# not a heading\n```",
        messages: ["@octocat see #1 <img src=x onerror=alert(1)>"],
      },
    };
    const md = githubIssue(hostile, { ...contextOf(report), url: "https://example.com/<script>" });
    expect(md).toContain("``a`b > [x](javascript:alert(1))``");
    expect(md).toContain("````html\n```\n# not a heading\n```\n````");
    expect(md).toContain("- \\@octocat see \\#1 \\<img src=x onerror=alert\\(1\\)\\>");
    expect(md).toContain("`https://example.com/<script>`");
    // Every < from the page is either escaped or inside code.
    expect(md).not.toMatch(/(^|[^\\`])<img/m);
  });
});

describe("findingMarkdown", () => {
  it("is a section with the same facts, without the issue's notice line", () => {
    const report = fixtureJson("audit");
    const item = itemOf(report, (i) => i.kind === "contrast" && i.state === "failed", "a contrast failure");
    const md = findingMarkdown(item, contextOf(report));
    expect(md.startsWith(`### ${escapeInline(findingTitle(item))}\n`)).toBe(true);
    expect(md).toContain("**Fix:**");
    expect(md).toContain("- AA: `color: #767676;` reaches 4.54:1");
  });

  it("says exempt text needs no fix", () => {
    const report = fixtureJson("audit");
    const item = itemOf(report, (i) => i.state === "exempt", "exempt text");
    expect(findingMarkdown(item, contextOf(report))).toContain("No fix is needed.");
  });
});

describe("wording of the copied Markdown", () => {
  it("never gives a verdict, a score or a percentage, for every finding in every fixture", () => {
    for (const name of FIXTURE_NAMES) {
      const report = fixtureJson(name);
      for (const e of entriesFor(report)) {
        for (const md of [githubIssue(e.item, contextOf(report)), findingMarkdown(e.item, contextOf(report))]) {
          // The notice is escaped in the issue; unescape it so the allowed sentence is recognised.
          const text = md.replace(/\\(.)/g, "$1");
          expect(bannedWordsIn(text, true), `${name} ${e.key}`).toEqual([]);
        }
      }
    }
  });
});
