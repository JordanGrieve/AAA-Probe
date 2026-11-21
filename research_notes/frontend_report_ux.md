# How should Probe's report frontend work?

Research notes, 21 November 2026. The question: how do other tools present accessibility
results so people act on them, and what should Probe's frontend show, given that the people
we present results to must be able to make decisions from it.

Sources are linked inline. Several vendor help centres blocked automated reading (Siteimprove,
Level Access, Pope Tech help, TPGi, G2), so claims about those come from university guides,
vendor marketing pages or search summaries, and are marked as such.

## 1. What the established tools do

| Tool | How a page's results are shown | Grouping and priority | "Needs a person" | Site level | Score? |
|---|---|---|---|---|---|
| **WAVE** (WebAIM) | Icons injected into the live page. A sidebar with Summary, Details, Reference, Structure and Contrast tabs. A code view | By type: error, contrast, alert, feature, structure, ARIA | Shown as alerts, with the evidence (for example, the alt text) for a person to judge | None (single page) | **No.** "We never indicate that your page is accessible or if it has 'passed' WAVE" ([help](https://wave.webaim.org/help)) |
| **Pope Tech** (built on WAVE) | WAVE's view per page, plus "WAVE Inspect" | By error type or by page. **Template and content regions**, so a header issue is "fix once, fixes every page" ([UMN guide](https://it.umn.edu/services-technologies/how-tos/pope-tech-set-regions-use-templates-your)) | Dismiss with notes, and an audit trail of who dismissed what ([features](https://pope.tech/features)) | Dashboard: most common issues, errors by group, issues over time. Scheduled scans, emailed reports, "delta since the last report" | Errors per page, not a 0 to 100 score ([USU guide](https://www.usu.edu/accessibility/websites/dashboard)) |
| **Siteimprove** | A page report that highlights each occurrence, so an editor can fix it in the CMS (university guides) | A **Responsibility** filter: content writer, developer, UX, visual design ([OSU](https://it.osu.edu/using-siteimprove)) | "Potential issues" with a "Start Review" flow, and decisions you can undo | Site-wide; each issue shows **how many points fixing it everywhere gains** (search summary) | Yes (the DCI score). Reviewers complain about false positives and the learning curve ([TrustRadius](https://www.trustradius.com/reviews/siteimprove-2025-08-12-07-23-03), [Iowa's false-positive list](https://its.uiowa.edu/services/siteimprove/fixing-siteimprove-issues)) |
| **axe DevTools / axe Monitor** (Deque) | Issues grouped by rule. Highlight, selector, source HTML, fix guidance. **"Share Issue"** makes a standalone page for one issue, with a screenshot ([docs](https://docs.deque.com/devtools-for-web/4/en/devtools-scanning)) | Impact: critical, serious, moderate, minor. Monitor ranks **common components and selectors** across pages ([docs](https://docs.deque.com/monitor/8.7/en/scan-overview)) | **Guided tests:** a questionnaire, saved progress, and "Replay" that asks only what changed ([docs](https://docs.deque.com/devtools-for-web/4/en/devtools-igt)) | Scan history and comparison between scans | Monitor: a percentage; a page with one critical issue scores 0% |
| **Accessibility Insights** (Microsoft) | Failures highlighted on the page. Each one opens the rule, the WCAG criterion, the element path, how to fix, and **"File issue" to GitHub or Azure Boards** ([FastPass](https://accessibilityinsights.io/docs/web/getstarted/fastpass/)) | By rule and WCAG criterion | "Needs review" is its own group. In assisted tests the tool finds the instances and a person marks each pass or fail. **Everything starts as "incomplete"** ([assessment](https://accessibilityinsights.io/docs/web/getstarted/assessment/)) | None. Exports to HTML or JSON | No |
| **Lighthouse** | A list in DevTools | Weighted by impact | Manual checks listed but not scored | None | **Yes, and widely criticised:** a near-unusable site scored 100 ([Matuzović](https://www.matuzo.at/blog/building-the-most-inaccessible-site-possible-with-a-perfect-lighthouse-score/)) |
| **TPGi ARC** | ARC Toolkit extension per page | "Recommended remediation priorities": the few errors that cause most failures | Not verified | **Density:** average failures per page over time (TPGi document) | Density, not a grade |
| **Silktide** | Page maps and a screen-reader preview | Shows which checks hold the score down and by how much. AI fix suggestions with **effort estimates**, turned into owned tasks ([about](https://silktide.com/accessibility-book/about-silktide/)) | Guided reviews | Yes | Yes |
| **Sa11y** | Highlights in the page, with a tooltip on how to fix, for content authors ([site](https://sa11y.netlify.app/)) | Checks can be turned off to cut noise | Not covered | None | No |

Negative example: the FTC fined accessiBe $1M in 2025 for automated-compliance claims
([FTC](https://ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million)).
That is why Probe has no score and no badge.

## 2. What makes results actionable

The same eight patterns recur in the tools people rate well:

1. **Point to the exact place:** a highlight, a screenshot crop, the selector and the HTML. Nobody acts on "an element somewhere".
2. **Group by problem first, then list where it happens.** One row per rule that expands into its instances.
3. **Collapse repeats.** "The same failure on 42 pages" or "in the shared header" is the biggest lever at site level (Pope Tech template regions, axe Monitor common components).
4. **Keep "needs a person" separate, and give it a workflow:** a decision for each item, and a state that stays open until someone decides.
5. **Route each issue to an owner:** developer, designer or content editor, or a GitHub issue.
6. **Show change over time:** what's new, what's fixed and what's still there since the last scan.
7. **Keep a record of dismissals:** who dismissed an item, why, and a way to undo it.
8. **Make one issue shareable:** a link or page a developer can act on without logging in to anything.

## 3. Where the established tools fall short, and where Probe can do better

- **Scores mislead, and the vendors keep having to explain them away.** Probe has none. The useful part of a score is "what should we do first?", and Probe can answer that directly by ranking fixes by how much they clear. It never has to grade the site.
- **False positives are the most common complaint** (Siteimprove reviews, Iowa's list, axe's Needs Review). Probe measures contrast from pixels and re-measures each fix, so a reader can see the evidence: the colours, the ratio and the fix.
- **Contrast fixes are generic everywhere else.** None of the docs I read showed a verified replacement colour per failure. That's an inference: I didn't try every product. Probe already has this.
- **"Not tested" is almost never shown.** Tools show what they found and stay quiet about what they skipped. Only Accessibility Insights ("incomplete") and Pope Tech's manual scorecard make missing coverage visible. Probe's "not tested, with reasons" is rare.
- **"Needs review" piles up with no context.** Probe can show why it couldn't decide, for example "text over a gradient, 6.47:1 to 8.40:1", with a crop.

## 4. Lessons from Probe's first real-site scan

Scanning a real portfolio site (Next.js, dark theme) gave 20 contrast failures. As a list of 20
rows, that reads like 20 problems. It is really **2 colour decisions**:

| Colour now | Used for | Failures | One change fixes them |
|---|---|--:|---|
| `#9397ab` on `#151825` | nav links, footer | 5 | `#9ea3b7` |
| `#9397ab` on `#232532` (cards) | card numbers, card captions | 10 | `#abb0c4` |
| `#9184d9` (accent) on `#151825` | buttons, links | 5 | `#a599ef` |

The fixes for `#9397ab` differ only because the ground differs. One lighter grey, `#abb0c4`,
clears all 15: 7.05:1 on the cards and over 8:1 on the page background. One accent,
`#a599ef`, clears the other 5. I checked both by recomputing the ratios from the scan's JSON.

Those colours come from CSS custom properties (`var(--color-neutral-400)`, `var(--color-accent)`).
"Change `--color-neutral-400` to `#abb0c4`, which fixes 15 items on this page" is the most
actionable thing Probe could say. For a client meeting, it turns 20 rows into 2 decisions.

**Engine work this needs:**
- Group failures by ink colour (straightforward from today's JSON).
- Find one fix that clears every ground the colour sits on (new: today each fix is per element).
- Report which CSS custom property set the colour, where the page uses one (new: read from the
  style sheets in the page).

## 5. Who reads the report, and what each reader needs to decide

| Reader | Their question | What answers it |
|---|---|---|
| Client, manager, site owner | "How bad is it, what do we fix first, and how much work is it?" | Short counts, never a score. The **fix list ranked by how much each fix clears**. A plain-language line per fix. What wasn't tested. A PDF or link to forward |
| Designer | "Which colours and components change?" | Colour decisions with before-and-after swatches. Grouped by design token or component |
| Developer | "Exactly what, where, and how?" | Selector, HTML, screenshot crop, a CSS line to copy, the WCAG criterion, a shareable issue link, export to GitHub issues |
| Accessibility specialist | "What did automation miss, and what's left for me?" | The "needs a human" queue with its evidence. "Not tested" with reasons. The scan conditions |

## 6. Recommended MVP, most valuable first

### View 1: the single-page report (the v1 acceptance: paste a URL, see real failures and fixes)

1. **Header:**
   - the URL, date, and **Copy link** and **Scan again** buttons;
   - the notice "An automated scan can't show a page is accessible. It shows what was measured.";
   - no score and no badge.
2. **"What to fix first":** the fixes, grouped and ranked by how many failures each clears, with level A before AA before AAA. For contrast that's the colour decisions above. For axe it's one row per rule, with its instance count.
3. **Three equal tabs:** Failed / Needs a human / Not tested. Equal weight, so "Failed" isn't read as the only verdict.
4. **Each finding:**
   - a screenshot crop with the element outlined;
   - the plain-language problem and who it affects;
   - the measured evidence;
   - for contrast, the verified fix with swatches and a copyable CSS line;
   - the selector and HTML behind a "Show code" toggle.
5. **The conditions card:** browser, viewport, colour scheme, what it waited for (including the new scroll and animation settling), what it couldn't look inside, and the axe-core version.
6. **Export:** JSON now, then PDF for forwarding to clients.

### View 2: issue detail, with a permalink

One finding, shareable on its own: what's wrong, who it affects, the evidence, the fix, and
a crop. Like axe's "Share Issue". This is the page a developer gets sent.

### View 3: the site report (after multi-page scans exist)

- **Repeats collapsed:** "same failure on 42 pages", with a likely-template badge.
- **Changes since the last scan:** new, fixed and still present.
- **Status per item:** open, fixed (confirmed by a rescan), or dismissed with a reason and a name.

### Later

- Owner tags (developer, design, content) and export to GitHub issues.
- Scheduled scans and emailed changes.
- Views per role.
- A guided pass through the "needs a human" queue.

## 7. Engine work the frontend needs (not in today's JSON)

| Need | Why | Size |
|---|---|---|
| Screenshot of the page, and a crop per finding | Every respected tool locates issues visually. Selectors alone don't work for clients | Medium: the probe already takes screenshots, but doesn't keep them |
| Group failures into fix decisions (by colour, and by axe rule) | Turns 20 rows into 2 decisions | Small (grouping); medium (one fix across several grounds) |
| The CSS custom property behind a colour | "Change this token" is what a designer acts on | Medium |
| Plain-language text and "who it affects" per rule | Clients don't read WCAG numbers | Small: write it once per rule; axe's help text covers part of it |
| An HTML snippet for contrast findings | Developers expect it (axe findings already have one) | Small |
| Audit storage and IDs | Permalinks, history and comparisons between scans | Part of the hosted scanner (API, queue, Postgres) |

## 8. Constraints that still apply

- The frontend must itself meet WCAG 2.2 AAA (HANDOFF §2). The report page will be audited by Probe.
- No score, no badge, and never "compliant" or "passes" (HANDOFF §10).
- Next.js on Vercel (HANDOFF §3). The hosted scanner also needs the API, queue and SSRF defences in HANDOFF §5 and §9 before it can scan URLs that strangers submit.

## Not verified

- Siteimprove, Level Access and TPGi interface details from their own docs.
- Pope Tech's official help centre.
- The text of G2 reviews.
- WAVE's Details panel toggles.
- How people talk about these tools on Reddit.
