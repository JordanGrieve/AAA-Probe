# Competitive landscape of automated web accessibility testing and monitoring tools (features and pricing, as of November 2026)

Research date: 15 November 2026. All prices were read on that date unless a different date is given. "Third-party" means the figure did not come from the vendor and should be treated as an estimate. Several comparison blogs that surfaced (TestParty, A11yProof, GetWCAG, accessibilitychecker.org, Askem) are themselves competitors of the tools they describe; their figures are labelled wherever used.

## 1. Pope Tech: what it is, WebAIM/WAVE relationship, features, customers, pricing

### Takeaway
Pope Tech is the closest "honest, cheap, page-count priced" competitor: a hosted monitoring platform on the WAVE engine with a free 25-page tier and paid plans from $25/month, but its API and CI/CD features only start at the $225/month Business Plus tier. It sells page-count monitoring and dashboards, not computed fixes.

### Cited Findings
- Free plan: 25 pages, $0, no credit card, 2 users, 1 website, 1 group; includes scheduled scanning and reports, progress tracking, dismissing results, an automated testing score. "Powered by the WAVE testing engine". — [Pope Tech pricing](https://pope.tech/pricing)
- Team plan: 50 to 500 pages, from $25/month billed annually ($30/month billed monthly); unlimited users, websites and groups; adds multi-website dashboard, group scans/reports, group hierarchies. — [Pope Tech pricing](https://pope.tech/pricing)
- Business Plus: 500 to 1,000,000+ pages, from $225/month billed annually ($270 monthly); adds guided manual testing (AIM score guided manual test) and manual test tracking, scanning behind login, developer API, GitHub and Bitbucket CI/CD, SSO, Jira/Asana ticketing, YouTube caption detection, annual consultation, PDF scanning add-on (beta). — [Pope Tech pricing](https://pope.tech/pricing)
- Professional: from $400/month at the 500-page tier billed annually; adds training programme, training seats, help desk, WebAIM 4-hour training, one annual AIM Score by WebAIM, scheduled manual tests. Enterprise/custom is "Contact Us". Rescanning is unlimited on every tier. — [Pope Tech pricing](https://pope.tech/pricing)
- A "Pope Tech for Canvas Courses" product with a Canvas Accessibility Dashboard is listed in the product menu, and the pricing page links to a Higher Education solutions page, but no Canvas price or education discount is published on the pricing page. — [Pope Tech pricing](https://pope.tech/pricing)

### Inferences
- Pope Tech's price ladder (free 25 pages, $25/month for 50 pages, API only at $225/month) leaves a clear gap for an API-first product priced per scan for developers who want data, not dashboards.
- Because Pope Tech inherits WAVE's rule set, it inherits WAVE's AA-oriented contrast checks and its "alerts" category; nothing on the pricing page indicates computed fixes or AAA options.

### Gaps
- Canvas pricing and any education/government discount could not be found (the guessed URL pope.tech/canvas returned 404; the pricing page does not state them). Not verified.
- The exact commercial relationship between Pope Tech and WebAIM (licensing vs partnership) was not confirmed from a primary source in this session; the pricing page only confirms the WAVE engine and bundled WebAIM training/AIM Score services.
- Per-page price curve between the "starting at" points was not captured (the page uses a slider).

## 2. WebAIM WAVE: extensions, API pricing, standalone licence, terms on automated use

### Takeaway
WAVE is the incumbent pay-per-page accessibility API: $0.025 to $0.04 per credit, 1 to 3 credits per page, 100 free credits. Its terms explicitly forbid automated use outside the API, and the self-hosted engine costs $4,000 to $12,000 a year.

### Cited Findings
- WAVE API credit pricing: 250 to 999 credits at $0.04 each (minimum purchase 250 credits, $10); 1,000 to 9,999 at $0.03; 10,000+ at $0.025. A basic analysis of one page costs 1 credit; more detailed report types cost 2 or 3 credits per request. All new accounts get 100 free credits. — [WAVE API](https://wave.webaim.org/api/)
- WAVE Stand-alone API and Testing Engine (self-hosted): Basic $4,000/year (100,000 API requests, up to 3 domains, 1 installation); Expanded $8,000/year (300,000 requests, up to 10 domains, 3 installations); Unlimited $12,000/year. Data distribution is "Licensee only" (or "as authorized" on Unlimited). Integrating WAVE into your own accessibility tool requires custom licensing. The Testing Engine is a JavaScript library usable with Node, Selenium or Puppeteer; the API needs PHP and Node. — [WAVE Stand-alone](https://wave.webaim.org/standalone)
- Terms: "you may not use WAVE in an automated manner" except via the API; spiders/bots that submit URLs, and bulk saving of reports, are prohibited; selling or redistributing WAVE reports or data (error counts, listings) needs WebAIM's written permission; repeat abuse can lead to IP blocking. — [WAVE Terms of Use](https://wave.webaim.org/terms)
- In the 2018 GOV.UK tool audit, WAVE found 30% of 142 deliberately introduced barriers (39% including potential barriers flagged for review). — [GOV.UK accessibility tool audit](https://alphagov.github.io/accessibility-tool-audit/)

### Inferences
- WAVE API effective price: $0.025 to $0.12 per page depending on volume and report type (derived from 1 to 3 credits at $0.025 to $0.04). This is the most directly comparable published per-page price for Probe's HTTP API.
- A product cannot legally be built by scripting the WAVE extension or reselling WAVE output without a custom licence; Probe's axe-core (MPL-2.0, see section 5) plus own-probes route avoids that.

### Gaps
- Which specific `reporttype` values cost 1, 2 or 3 credits was not stated in the text retrieved. (From background knowledge, not verified this session: reporttype 1 = counts only, 1 credit; reporttype 2 = item detail, 2 credits; reporttypes 3 and 4 = XPath/CSS selectors, 3 credits.)
- What the WAVE extension checks in detail (rule list, contrast level) was not fetched. Background knowledge, unverified here: WAVE reports Errors, Contrast Errors, Alerts, Features, Structural Elements and ARIA, and its contrast check is at the AA thresholds.

## 3. Deque: axe DevTools, Linter, Developer Hub, Monitor, Auditor, AI features

### Takeaway
Deque gives away the engine (axe-core) and a free extension, sells a Pro extension at roughly $45 per user per month, and bundles everything developer-facing (Linter, Developer Hub, MCP Server, CI/API) into a sales-only "axe DevTools for Web" bundle. Its AI direction in 2026 is agentic remediation via the Axe MCP Server.

### Cited Findings
- The current Deque plans page shows no prices in its text: free extension (page-by-page automated testing), Pro extension (AI-enhanced features, Intelligent Guided Tests, user-flow testing, Jira integration, 14-day trial, a monthly AI-credit allotment), and the "axe DevTools for Web" bundle (Pro plus MCP connections, Linter, low-code config, CI/CD and API integrations; contact sales). axe Monitor (site-wide scanning and reporting) and axe Auditor (structured manual testing) have no published price. — [Deque plans and pricing](https://www.deque.com/axe/devtools/pricing/)
- A web search surfaced a Deque pricing page listing axe DevTools Pro at $45 per user per month with Enterprise "contact us"; TrustRadius lists a $40/user/month starting price; an older Deque launch post gave $45/month or $500/year. — [Deque plans page (search result)](https://deque.com/?p=37102); [TrustRadius](https://www.trustradius.com/products/deque-systems-axe-devtools/pricing); [Deque launch post](https://www.deque.com/blog/deque-launches-axe-devtools-pro/). Note the conflict: my direct fetch of the pricing page returned no numeric prices, so $45 is "seen in search snippet", not confirmed on the live page.
- axe Developer Hub adds accessibility testing to existing end-to-end suites (Playwright, Cypress, Puppeteer, WebdriverIO, Selenium Java) with one config change, "detects changes", catches new issues and de-duplicates; it is only sold inside the axe DevTools for Web bundle, not standalone, with no free plan listed. — [axe Developer Hub](https://www.deque.com/axe/developer-hub/)
- Axe MCP Server has been included in the axe DevTools for Web bundle at no extra cost since February 2026. It exposes an `analyze` tool (scan with axe) and a `remediate` tool that returns code-level fix guidance for coding agents, backed by axe Assistant (Deque's generative AI chatbot trained on Deque University). Requires Docker and a bundle subscription. — [Deque blog: Axe MCP Server included](https://www.deque.com/blog/axe-devtools-for-web-now-includes-axe-mcp-server-for-earlier-fixes-and-faster-delivery/); [MCP listing](https://claudemarketplaces.com/mcp/io.github.dequelabs/axe-mcp-server)
- Deque case study (vendor-reported) claims a media enterprise cut remediation from 257 hours to 4 using agents plus the MCP Server. — [Deque case study](https://www.deque.com/resources/axe-mcp-server-faster-accessibility-remediation/)
- axe-core itself: 7,826 GitHub stars, latest release v4.14.0 on 5 October 2026, pushed 13 November 2026. — [dequelabs/axe-core](https://github.com/dequelabs/axe-core)

### Inferences
- Deque's fix guidance is LLM-generated advice routed through an agent, gated behind an enterprise bundle. It is not a deterministic computed value returned in an open API response. That is a different product shape from Probe's "computed fix as data".
- Deque does not sell a simple pay-per-URL hosted scan API to individuals; the nearest thing is the sales-only bundle.

### Gaps
- No published prices for axe Monitor, axe Auditor, the Linter or the bundle. No third-party contract figures for Deque were found this session.
- Whether Developer Hub fails a PR only on new issues relative to a base branch is implied ("catch new issues", an illustration with "Merging is blocked") but not explicitly documented on the product page.

## 4. Google Lighthouse and PageSpeed Insights accessibility score

### Takeaway
Lighthouse is free, ubiquitous, and runs a subset of axe-core as 55 weighted pass/fail audits. It is the "good enough" default most developers compare against, and its score is widely misread as compliance.

### Cited Findings
- The Lighthouse accessibility score is a weighted average of accessibility audits, each strictly pass/fail (no partial credit), with weights of 3, 7 or 10 derived from axe user-impact ratings. The scoring table lists 55 weighted audits; manual audits and low-impact/best-practice audits do not affect the score. — [Chrome for Developers: Lighthouse accessibility scoring](https://developer.chrome.com/docs/lighthouse/accessibility/scoring)
- Lighthouse: 31,113 stars, latest v13.6.0 (27 October 2026). Lighthouse CI: 7,147 stars, latest v0.16.1 (11 November 2026). Both actively maintained. — [GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse); [GoogleChrome/lighthouse-ci](https://github.com/GoogleChrome/lighthouse-ci)
- The PageSpeed Insights API v5 "get started" page documents an optional API key appended as `key=` and does not state pricing or quotas on that page. — [PageSpeed Insights API: Get started](https://developers.google.com/speed/docs/insights/v5/get-started)
- Third-party sources (not Google) give the keyed quota as 25,000 requests/day; figures for per-minute limits conflict between sources. — [DebugBear on Lighthouse accessibility](https://www.debugbear.com/blog/lighthouse-accessibility) (aggregated in search results; treat as unverified)

### Inferences
- Lighthouse/PSI is effectively a free hosted "URL in, axe-subset JSON out" API. Probe cannot compete on basic detection price; it has to compete on what Lighthouse does not return: computed fixes, AAA, WCAG 2.2 checks, and explicit "could not measure" output.
- Because every audit is pass/fail at page level, Lighthouse cannot express partial or uncertain results, which is the opposite of Probe's "honest reporting" stance.

### Gaps
- The official PSI quota and the mechanism for requesting only the accessibility category (believed to be `category=ACCESSIBILITY`, from background knowledge) were not confirmed on a Google page this session.
- Whether Lighthouse 13 enables any AAA or WCAG 2.2 axe rules was not verified; given axe-core disables them by default (section 10), it is unlikely.

## 5. Open-source runners and their maintenance status

### Takeaway
The open-source layer is healthy and free: axe-core, Pa11y, IBM Equal Access, Lighthouse and Accessibility Insights all shipped releases in 2026. None of them is a hosted service, and none returns computed fixes.

### Cited Findings
GitHub figures read from the GitHub API on 15 November 2026.
- axe-core: 7,826 stars, v4.14.0 (5 Oct 2026), active. — [dequelabs/axe-core](https://github.com/dequelabs/axe-core)
- Pa11y: 4,601 stars, v10.0.0 (28 Aug 2026), active. Runners are `htmlcs` (HTML_CodeSniffer, default) and `axe`; standards WCAG2A, WCAG2AA (default) and WCAG2AAA, with AAA "currently used only by" the HTML_CodeSniffer runner; warnings and notices are "ignored by default" and need `--include-warnings` / `--include-notices`. Pa11y 10 requires Node 22.13+. — [pa11y/pa11y](https://github.com/pa11y/pa11y)
- pa11y-ci: 647 stars, v5.0.0 (5 Oct 2026), active. — [pa11y/pa11y-ci](https://github.com/pa11y/pa11y-ci)
- IBM Equal Access Accessibility Checker: 787 stars, v4.0.35 released 13 Nov 2026, very active. Results are categorised as Violation, Needs review, and Recommendation; rules centre on WCAG 2.2 A and AA plus Section 508 and EN 301 549. — [IBMa/equal-access](https://github.com/IBMa/equal-access); [IBM checker rule sets](https://www.ibm.com/able/requirements/checker-rule-sets); [Sparkbox review](https://sparkbox.com/foundry/ibm_equal_access_evaluation_tool_website_accessibility_audit_website_accessibility_checker)
- Accessibility Insights for Web (Microsoft): 963 stars, web@2.49.0 (8 Sep 2026), active. — [microsoft/accessibility-insights-web](https://github.com/microsoft/accessibility-insights-web)
- Accessibility Insights Action: 99 stars; last tagged release v3.10.0-sources-ado on 13 Feb 2025 although the repo was pushed 9 Nov 2026. — [microsoft/accessibility-insights-action](https://github.com/microsoft/accessibility-insights-action)
- Accessibility Insights Service: 79 stars, no tagged releases, pushed 13 Nov 2026. — [microsoft/accessibility-insights-service](https://github.com/microsoft/accessibility-insights-service)
- QualWeb: 25 stars; last release (a sub-package) 5 Dec 2025; last push 26 Sep 2026. Low activity. — [qualweb/qualweb](https://github.com/qualweb/qualweb)
- Alfa (Siteimprove's open engine): 135 stars, no GitHub "releases" objects, pushed 12 Nov 2026 (active). Implements ACT rules and outputs EARL as JSON-LD; W3C lists both a fully automated and a semi-automated Alfa implementation. — [Siteimprove/alfa](https://github.com/Siteimprove/alfa); [W3C ACT implementation: Alfa](https://www.w3.org/WAI/standards-guidelines/act/implementations/alfa)
- Playwright's official guidance recommends `@axe-core/playwright`, warns that "many accessibility problems can only be discovered through manual testing", and suggests handling known issues with `exclude()`, `disableRules()`, or snapshotting a fingerprint of rule ID plus target selectors. Its example tag set is `wcag2a, wcag2aa, wcag21a, wcag21aa`. — [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing)
- Storybook's accessibility addon runs axe on stories locally; Chromatic builds on it (section 8). — [Chromatic accessibility docs](https://www.chromatic.com/docs/accessibility/)
- GitHub publishes its own "AI-powered Accessibility Scanner" Action (github/accessibility-scanner): it scans, files issues, and can assign them to Copilot to propose fix PRs; the repo warns it "cannot guarantee fully accessible code suggestions". Described as beta in the repo; Marketplace shows v3.1.0 (status conflict between sources). — [github/accessibility-scanner](https://github.com/github/accessibility-scanner)

### Inferences
- The Accessibility Insights Action looks stale as a GitHub Action (no GitHub-targeted release since early 2025), and Microsoft-family attention has moved to GitHub's own accessibility scanner. This leaves "free, maintained, axe-based GitHub Action with diff support" less crowded than it appears.
- Pa11y's AAA mode depends on HTML_CodeSniffer, an older engine, so the popular open-source route to AAA is weak; this supports Probe's AAA positioning.

### Gaps
- Star counts and release dates for axe-core-npm, HTML_CodeSniffer, Sa11y, AChecker, axe-linter-action, Storybook and github/accessibility-scanner were not retrieved (GitHub API rate limit, HTTP 403). HTML_CodeSniffer and AChecker are believed (background knowledge, unverified) to be effectively unmaintained.
- Storybook a11y addon specifics (default rule set, test-mode behaviour) were only seen via Chromatic's docs.
- Whether IBM's checker has any AAA rules could not be confirmed.

## 6. Enterprise platforms: who they are, contract sizes, published prices

### Takeaway
Enterprise monitoring platforms are sold by quote, typically $15,000 to $100,000+ a year. Only a few publish prices (Stark, BrowserStack, UserWay's monitoring add-on, TPGi's ARC usage price). The whole tier is built around crawls, dashboards and governance, not single-URL data APIs.

### Cited Findings
- Siteimprove: no public pricing. Vendr buyer guide shows an average contract value of $15,572 and says annual contracts typically range from $15,000 to $150,000+ depending on page count, modules and term. Capterra shows a starting price of $2,000/year. UK G-Cloud lists Siteimprove Inclusivity at £8,000 to £28,700 a licence. — [Vendr: Siteimprove](https://www.vendr.com/buyer-guides/siteimprove) (third-party); [Capterra](https://capterra.com/p/164806/Siteimprove/pricing) (third-party); [UK Digital Marketplace, G-Cloud 14 listing](https://www.applytosupply.digitalmarketplace.service.gov.uk/g-cloud-14/services/629075470138724) (procurement record, as summarised in search results)
- Level Access: completed its merger with eSSENTIAL Accessibility in August 2022 (KKR and JMI backed) and completed the acquisition of UserWay in early 2024 (announced December 2023; one tracker reports a $99m price). — [Level Access on the eA merger](https://www.levelaccess.com/blog/essential-accessibility-and-level-access-finalize-merger/); [Level Access acquires UserWay](https://www.levelaccess.com/news/level-access-acquires-userway/); [Business Wire, 19 March 2024](https://www.businesswire.com/news/home/20240319489734/en)
- Level Access pricing: not published. Vendr shows $25,000 to $115,652 per year with a median contract of $43,250; an AWS Marketplace listing shows a 12-month Level Access Platform contract at $75,000 and an enterprise unit at $250,000. — [Vendr: Level Access](https://www.vendr.com/marketplace/level-access) (third-party); [AWS Marketplace](https://aws.amazon.com/marketplace/pp/prodview-2ukeoidknrega)
- TPGi ARC: TPGi's own tier comparison lists $0.10 per URL analysed and a free tier with monthly scans of 5 pages per domain; Capterra (Australia) lists Free $0, Essentials $29/seat/month, Enterprise $59/seat/month. Sources conflict. — [TPGi ARC tier comparison](https://www.tpgi.com/arc-tier-comparison4); [Capterra AU](https://www.capterra.com.au/software/185524/arc-monitoring) (third-party)
- Silktide: no published prices; plans are Grow, Protect (accessibility for websites and PDFs, monitoring, policies) and Complete (adds SOC 2, VPAT, SSO). Free tools: Accessibility toolbar (Chrome), free homepage scan/website grader, Accessibility Index, cookie banner. — [Silktide pricing](https://silktide.com/pricing/)
- Monsido: acquired by Acquia from CivicPlus in January 2024, renamed Acquia Optimize in late 2024, and renamed again to Acquia Web Governance in October 2025. — [Acquia press release](https://www.acquia.com/newsroom/press-releases/acquia-to-acquire-monsido); [Boise State, Nov 2024](https://www.boisestate.edu/accessibility/2024/11/12/monsido-is-now-acquia-optimize/); [Boise State, Oct 2025](https://www.boisestate.edu/webguide/2025/10/15/acquia-optimize-is-now-acquia-web-governance/)
- DubBot: no published pricing; G2 says the vendor has not provided pricing. — [G2: DubBot pricing](https://www.g2.com/products/dubbot/pricing)
- Stark (published): Premium Pack from $198/user/year (min 3 seats); Launch from $2,500/year (monitors up to 100 pages, weekly scans); Grow from $8,000/year (1,000 pages, daily scans, CI/CD, iOS/Android, private URLs, draft VPAT, SSO); Scale from $21,000/year (4,000 pages, real-time scans). — [Stark pricing](https://www.getstark.co/pricing/)
- BrowserStack Accessibility (published): "Test & Monitor" plan shown at $1,099/month billed annually for a 5-user, 500-page configuration; Accessibility Toolkit is "Contact Sales". The page's own breakdown (5 users $300 plus 500 pages $1,039) does not sum to the headline, so treat as approximate. — [BrowserStack pricing](https://www.browserstack.com/pricing?product=accessibility-testing)
- AudioEye: plans are Basic Protection (automated; AudioEye itself says it covers about 50% of issues), Self-Serviced Protection (developer tools, scanner, expert audit, AudioEye MCP) and Maximum Protection (managed, custom fixes, "AudioEye Assurance" limited financial protection). No prices on the plans page; Capterra/Software Advice list a $49/month starting price. — [AudioEye plans](https://www.audioeye.com/plans-and-pricing/); [Software Advice](https://www.softwareadvice.com/compliance/audioeye-profile/) (third-party)
- Evinced: pricing on request; third-party listings disagree on whether there is a free version or trial. Offers Flow Analyzer, SDKs for test frameworks, and Web and Mobile MCP servers, which need an Evinced account and credentials from a sales representative. — [Evinced MCP docs](https://developer.evinced.com/MCP-Servers/intro); [SourceForge listing](https://www.sourceforge.net/software/product/Evinced) (third-party)

### Inferences
- The floor for "monitor 100 pages" from a named enterprise-style vendor with public pricing is roughly $990/year (UserWay monitoring, section 7) to $2,500/year (Stark Launch); Pope Tech undercuts both at about $300/year for 50 pages. A solo developer product priced per scan sits below all of these.
- None of these vendors positions a pay-as-you-go "URL list in, findings JSON out" endpoint as the primary product. TPGi's $0.10 per URL and WAVE's $0.025 to $0.12 per page are the only published per-page prices found.

### Gaps
- No pricing found for DubBot, Evinced, Silktide, Acquia Web Governance, Sa11y (believed to be a free open-source in-page checker from Toronto Metropolitan University; not verified this session), Equally AI or accessScan. These were not researched in depth; treat as open.
- No US GSA schedule or university purchasing records were retrieved. A Texas DIR price list for Level Access exists ([DIR-CPO-5113 PDF](https://levelaccess.com/wp-content/uploads/2024/10/Pricing-DIR-CPO-5113.pdf)) but was not read.
- Third-party monthly figures for Siteimprove ($500+/mo), Monsido ($300+/mo) and Silktide ($400+/mo) came from competitor blogs and are not reliable.

## 7. Overlay vendors, the FTC action and positioning implications

### Takeaway
Overlays are priced like cheap SaaS ($490 to $3,990 a year) and sold on compliance promises. The FTC's $1 million order against accessiBe and the 1,048-signatory Overlay Fact Sheet make "we fix the source, we do not claim compliance, we tell you what we could not test" a credible and differentiating stance.

### Cited Findings
- accessiBe accessWidget pricing, by monthly visits: Micro $59/month or $490/year (up to 5,000 visits); Growth $179/month or $1,490/year (up to 30,000); Scale $479/month or $3,990/year (up to 100,000); Enterprise custom. — [accessiBe pricing](https://accessibe.com/pricing)
- UserWay (a Level Access company) widget pricing: Small $490/year (up to 100K page views/month), Medium $1,490/year (up to 1M), Large custom; Pro Plus $1,190/year and Ultimate $2,490/year (up to 100K). Standalone monitoring: 100 pages $990/year, 500 pages $4,490/year, 1,500 pages $10,990/year. — [UserWay pricing](https://userway.org/pricing/)
- EqualWeb: third-party tracker lists Small $39/month, Medium $49/month, Large $109/month, Huge about $140.83/month, plus an undisclosed managed tier; G2 notes a free widget with limited features. — [PricingSaaS: EqualWeb](https://pricingsaas.com/companies/equalweb) (third-party); [G2](https://www.g2.com/products/equalweb/pricing) (third-party)
- FTC: complaint announced January 2025 alleging accessiBe misrepresented that accessWidget could make any website WCAG-compliant; final consent order approved 22 April 2025 (3-0 vote) requiring a $1 million payment and barring unsupported claims that its automated products make or keep a site WCAG-compliant. — [FTC press release, April 2025](https://ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million)
- Overlay Fact Sheet: 1,048 signatories; lists 45 overlay products including accessiBe, AudioEye, UserWay, EqualWeb, Recite Me and FACIL'iti. Objections: widget features duplicate what assistive technology already provides; automated repair is unreliable for alt text, form labels, focus and keyboard access; overlays cannot deliver full WCAG conformance; privacy risk from detecting assistive technology; some disabled users report overlays make sites harder to use. Signatories commit to advocating fixes at the source. — [Overlay Fact Sheet](https://overlayfactsheet.com/en/)
- AudioEye's own plan page states its automated tier covers about 50% of issues. — [AudioEye plans](https://www.audioeye.com/plans-and-pricing/)

### Inferences
- Positioning for Probe: never say "compliant" or "ADA/EAA compliant in one scan"; state coverage limits per criterion; output source-level fixes (CSS/hex values the developer applies) rather than runtime patches. This puts it on the practitioner side of the overlay divide and outside the FTC fact pattern.
- Overlay prices ($490/year entry) set small-business price expectations for "accessibility software", which is useful as an anchor for Probe's own pricing even though the products are different.

### Gaps
- The legal characterisation of the $1 million (consumer redress vs penalty) and the reported 20-year order term were not verified against the order text.
- EqualWeb and AudioEye official price pages did not yield numbers; figures above are third-party.

## 8. Developer and CI tools: who fails a PR only on new violations?

### Takeaway
True baseline/diff support exists in Chromatic (per-story baselines), Cypress Accessibility, and a few small open-source wrappers; the mainstream free runners (axe Actions, Pa11y CI, Lighthouse CI) gate on absolute thresholds or ignore lists. A URL-based GitHub Action with a built-in baseline is still uncommon.

### Cited Findings
- Chromatic accessibility tests: axe run on every Storybook story in Chromatic's cloud; each story has a baseline of accepted violations; only new or changed violations (identified by rule, DOM node and bounding box) are flagged for review; fixes are auto-accepted. Limits: Storybook only, Chrome only, and axe "Incomplete"/"Needs Review" results are not reported. — [Chromatic accessibility docs](https://www.chromatic.com/docs/accessibility/)
- Cypress Accessibility documents comparing results against a stored baseline so that only newly introduced violations surface, and blocking pull requests on that basis. — [Cypress: block pull requests](https://docs.cypress.io/accessibility/block-pull-requests)
- a11y-delta: open-source tool that runs axe-core via Playwright against a baseline URL and a candidate URL and fails only on new violations. — [a11y-delta listing](https://awesome.ecosyste.ms/projects/github.com%2Faks-builds%2Fa11y-delta)
- Playwright's guidance offers no baseline feature, only excludes, disabled rules and fingerprint snapshots that the team maintains. — [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing)
- axe Developer Hub claims change detection and new-issue catching with de-duplication, but is only available in Deque's paid bundle. — [axe Developer Hub](https://www.deque.com/axe/developer-hub/)
- Pope Tech includes GitHub and Bitbucket CI/CD from the Business Plus tier ($225/month+). — [Pope Tech pricing](https://pope.tech/pricing)
- Stark supports CI/CD only on Grow ($8,000/year) and Scale. — [Stark pricing](https://www.getstark.co/pricing/)
- GitHub's accessibility scanner Action files issues and can hand them to Copilot for fix PRs. — [github/accessibility-scanner](https://github.com/github/accessibility-scanner)

### Inferences
- "Fail the PR only on new violations, for arbitrary URLs (preview deployments), with no Storybook or Cypress dependency" is a real gap among free and low-cost tools. Chromatic's fingerprint (rule + node + bounding box) is a useful prior-art model for Probe's diffing.
- Chromatic dropping axe's incomplete results is a concrete example of the market hiding "could not test" data that Probe plans to expose.

### Gaps
- Lighthouse CI (assertion/budget based, with build-to-build comparison in its server) and Pa11y CI (thresholds and ignore lists) baseline behaviour was not verified from primary docs this session; the statement that they lack new-violations-only gating is from background knowledge.
- Evinced, BrowserStack and Percy baseline behaviour was not confirmed. Percy is a visual-diff product; no accessibility diff feature was found.
- Chromatic pricing for accessibility tests was not on the docs page.

## 9. AI remediation and "fix suggestion" features; does anyone compute concrete values?

### Takeaway
Fix suggestions are now common, but almost all are LLM-generated advice or code patches behind enterprise plans. Deterministic "nearest passing colour" exists in design and inspection tools (Chrome DevTools, Polypane, Stark), not as a field in a scanning API. No tool was found that returns a computed CSS hit-area snippet for target size.

### Cited Findings
- Chrome DevTools: the Color Picker's contrast section shows AA and AAA status and threshold lines, with a "Use suggested color" action that applies a text colour meeting the chosen level. Interactive, per element. — [Chrome DevTools contrast docs](https://developer.chrome.com/docs/devtools/accessibility/contrast)
- Polypane: its contrast checker suggests the nearest sufficiently contrasting colour when it finds an issue; the author also built an extension that auto-fixes low-contrast text to a preferred ratio. — [Polypane blog](https://polypane.app/blog/fixing-contrast-issues-on-your-own-site-and-elsewhere/)
- Stark: Sidekick (AI assistant) gives AI-generated foreground/background colours to fix contrast and can draw suggestions from the team's design-system library; browser extension shows a live preview of colour and typography suggestions. Available on Premium and above. — [Stark: Meet Sidekick](https://www.getstark.co/blog/meet-sidekick-ai-powered-accessibility-assistant); [Stark: design system colours](https://www.getstark.co/blog/design-system-library-colors-in-Stark/)
- Deque: Axe MCP Server `remediate` tool returns code-level fix guidance to coding agents via axe Assistant; bundle subscribers only. — [Deque blog](https://www.deque.com/blog/axe-devtools-for-web-now-includes-axe-mcp-server-for-earlier-fixes-and-faster-delivery/)
- Siteimprove: "AI Remediate" provides AI-generated code fixes in context (credit-based, on Accessibility Pro/Advanced; users are told to validate fixes). The Fall '26 release (13 October 2026) added a CMS Remediation Agent for WordPress and Drupal and a PDF Remediation Agent; a Siteimprove MCP server with connectors to Claude, Lovable, VS Code and Figma launched 30 June 2026. The agent does not suggest changes for theme/template code or scripts. — [Siteimprove AI Remediate help](https://help.siteimprove.com/support/solutions/articles/80001129640-ai-remediate-an-accessibility-product-); [Siteimprove Fall '26 release](https://www.siteimprove.com/launch/fall-2026-release/); [CMSWire](https://www.cmswire.com/digital-experience/siteimprove-embeds-accessibility-agent-in-claude-figma-vs-code/)
- GitHub: accessibility scanner Action assigns issues to Copilot for proposed fix PRs, with a warning to review before merging. — [github/accessibility-scanner](https://github.com/github/accessibility-scanner)
- AudioEye: "custom-written fixes" on the managed plan and an AudioEye MCP on the self-serviced plan. — [AudioEye plans](https://www.audioeye.com/plans-and-pricing/)
- accessibilitychecker.org: all paid plans include "AI-assisted fixes". — [accessibilitychecker.org pricing](https://accessibilitychecker.org/pricing)
- Small standalone checkers already use the same technique Probe plans: stepping HSL lightness to the first value reaching 4.5:1, or searching OKLCH for the nearest hue-preserving passing colour. — [search results summarising several contrast checkers, e.g. a11yproject post](https://www.a11yproject.com/posts/fixing-contrast-issues-on-your-own-site-and-elsewhere)

### Inferences
- The "nearest passing colour" idea is not novel in itself. What appears to be unoccupied is delivering it (a) from a page scan rather than a manual picker, (b) for both AA and AAA in one response, (c) as structured API data, and (d) alongside other computed fixes (hit-area CSS, px to rem).
- No source found describes any scanner emitting a ready-to-paste CSS snippet for undersized targets or a computed px-to-rem conversion. This is absence of evidence from a limited search, not proof of absence.
- Enterprise AI remediation is credit-metered and non-deterministic, with vendors telling users to validate output. A deterministic, reproducible computed fix is a different and defensible claim.

### Gaps
- Evinced, Level Access and BrowserStack AI fix features were not confirmed from primary sources.
- The WebAIM Contrast Checker's behaviour (believed to offer lightness sliders rather than an automatic suggestion; background knowledge) was not verified.
- Whether axe DevTools Pro's "AI-enhanced" features include colour suggestions is unknown.

## 10. Which tools test at AAA (1.4.6 contrast 7:1, 2.5.5 target size 44px)?

### Takeaway
AAA is available but off by default almost everywhere, and coverage is thin: axe-core ships three AAA rules (including 7:1 contrast) all disabled by default, has no 2.5.5 (44px) rule, and even its WCAG 2.2 AA target-size rule is disabled by default.

### Cited Findings
- axe-core AAA rules, all "disabled by default": `color-contrast-enhanced` (SC 1.4.6), `identical-links-same-purpose` (SC 2.4.9, needs-review only), `meta-refresh-no-exceptions` (SC 2.2.4 / 3.2.5). No rule for SC 2.5.5 appears in the list. — [axe-core rule descriptions](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md)
- axe-core's `target-size` rule maps to WCAG 2.2 AA SC 2.5.8 and is also disabled by default "until WCAG 2.2 is more widely adopted and required". — [axe-core rule descriptions](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md)
- Pa11y supports a WCAG2AAA standard, but only through its HTML_CodeSniffer runner; default is WCAG2AA. — [pa11y/pa11y](https://github.com/pa11y/pa11y)
- Chrome DevTools shows AAA contrast thresholds and suggests an AAA-passing colour in the picker. — [Chrome DevTools contrast docs](https://developer.chrome.com/docs/devtools/accessibility/contrast)
- Playwright's documented default tag set stops at WCAG 2.1 AA, mirroring Accessibility Insights' automated checks. — [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing)
- IBM's checker focuses on WCAG 2.2 Level A and AA. — [IBM checker rule sets](https://www.ibm.com/able/requirements/checker-rule-sets)

### Inferences
- A 44px (2.5.5) target-size check with a computed fix appears to have no mainstream open-source equivalent, since axe only implements the 24px AA criterion (2.5.8) and leaves it off by default. Probe's custom probes fill a real engine-level gap.
- "Tests up to WCAG 2.2 AAA by default" is a simple, verifiable differentiator against Lighthouse, Playwright defaults, Accessibility Insights and IBM.

### Gaps
- AAA options in Siteimprove, Silktide, Level Access, Acquia Web Governance and WAVE were not verified. (Background knowledge, unverified: Siteimprove and Silktide let customers choose A/AA/AAA conformance level.)
- The 24 CSS px threshold for axe's target-size rule is from the WCAG definition of SC 2.5.8, not stated in the axe doc fetched.

## 11. Which tools report "needs review" or "could not test" explicitly?

### Takeaway
The engines do produce uncertainty data (axe "incomplete/needs review", IBM "Needs review", Alfa/EARL "cantTell", WAVE "alerts", Pa11y warnings/notices), but downstream products commonly hide it: Lighthouse reduces everything to pass/fail, Pa11y drops warnings by default, and Chromatic discards incomplete results.

### Cited Findings
- axe-core marks many rules with issue type "failure, needs review" (for example `color-contrast-enhanced` and `target-size`), meaning the same rule can return a definite failure or an item for human review. — [axe-core rule descriptions](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md)
- Chromatic: axe "Incomplete" and "Needs Review" results are not reported. — [Chromatic accessibility docs](https://www.chromatic.com/docs/accessibility/)
- Lighthouse: every audit is pass or fail; manual audits are listed separately and do not affect the score. — [Lighthouse accessibility scoring](https://developer.chrome.com/docs/lighthouse/accessibility/scoring)
- Pa11y: warnings and notices are "ignored by default". — [pa11y/pa11y](https://github.com/pa11y/pa11y)
- IBM Equal Access: three result types, Violation, Needs review, Recommendation. — [Sparkbox review](https://sparkbox.com/foundry/ibm_equal_access_evaluation_tool_website_accessibility_audit_website_accessibility_checker)
- Alfa outputs EARL; W3C's ACT implementation pages note an implementation sometimes cannot tell the outcome, often due to technical limitations, and Alfa has a separate semi-automated implementation that asks questions. — [W3C ACT: Alfa semi-automated](https://www.w3.org/WAI/standards-guidelines/act/implementations/alfa-assisted/)
- GOV.UK's audit separated "barriers found" from "barriers and potential barriers found"; tools that flag potential issues for review detected more (FAE 28% vs 50%, Asqatasun 25% vs 47%, WAVE 30% vs 39%, axe 29% vs 30%). No tool exceeded 40% on definite detection across 13 tools and 142 barriers. Last updated 13 April 2018. — [GOV.UK accessibility tool audit](https://alphagov.github.io/accessibility-tool-audit/)
- AudioEye states its automated tier covers about 50% of issues. — [AudioEye plans](https://www.audioeye.com/plans-and-pricing/)

### Inferences
- No product found presents a first-class, per-criterion "could not measure, and here is why" section (for example text over a background image, or a criterion that is inherently manual). The raw data exists in axe's incomplete array; the gap is in surfacing and explaining it. This supports Probe's honest-reporting claim as differentiated in presentation rather than in underlying capability.
- The GOV.UK numbers (old but still the standard citation) give Probe an evidence-based way to state coverage limits.

### Gaps
- axe-core's API-level definition of `incomplete` and how Accessibility Insights and axe DevTools display it ("needs review") were not fetched from primary docs.
- The GOV.UK audit is from 2018; no equivalent independent 2025 or 2026 benchmark was found this session.

## 12. Free tiers and public free scanners, and how they convert

### Takeaway
Free scanners are lead-generation funnels: a homepage or 25-page scan, a score, then a sales call or a subscription. Truly free and unlimited options are the open-source engines and browser extensions, which need the user to run them.

### Cited Findings
- Pope Tech: permanent free plan, 25 pages, 1 website, 2 users, scheduled scans; converts via page count and team features. — [Pope Tech pricing](https://pope.tech/pricing)
- WAVE API: 100 free credits per new account, then pay per credit. — [WAVE API](https://wave.webaim.org/api/)
- TPGi ARC: free tier with monthly scans of 5 pages per domain. — [TPGi ARC tier comparison](https://www.tpgi.com/arc-tier-comparison4)
- Silktide: free homepage scan/website grader, free accessibility toolbar extension, Accessibility Index; paid plans by quote. — [Silktide pricing](https://silktide.com/pricing/)
- accessibilitychecker.org: 7-day free trial that withholds the full list of manual checks and the detail of which elements fail; paid per domain at Lite $69/month annual ($89 monthly) for 25 URLs, Starter $119 ($149) for 100 URLs, Growth $249 ($299) for 500 URLs; Tailored adds API access. One-off per-page paid scans also exist. — [accessibilitychecker.org pricing](https://accessibilitychecker.org/pricing); [paid scans documentation](https://accessibilitychecker.org/documentation/paid-web-accessibility-scans)
- Deque: free axe DevTools extension and free axe-core; Pro has a 14-day trial. — [Deque plans and pricing](https://www.deque.com/axe/devtools/pricing/)
- EqualWeb: free widget with limited features. — [G2: EqualWeb](https://www.g2.com/products/equalweb/pricing) (third-party)
- Lighthouse and PageSpeed Insights: free. — [Lighthouse scoring docs](https://developer.chrome.com/docs/lighthouse/accessibility/scoring)

### Inferences
- accessibilitychecker.org is the most direct commercial analogue to Probe's shape (pick URLs, pay per URL or small URL-count plans, fixes attached), and its prices ($69 to $299/month for 25 to 500 URLs) show what small-site buyers are being charged. API access is reserved for its custom tier, which leaves the developer/API buyer underserved.
- A credible free tier for Probe needs to match or beat "25 pages free" (Pope Tech) or "100 free page credits" (WAVE), and show full findings rather than a gated teaser, since gating detail is the common conversion tactic users resent.

### Gaps
- accessScan (accessiBe's free scanner) and AChecker were not researched from primary sources. Background knowledge, unverified: accessScan is a free single-URL scan that funnels to accessWidget; AChecker is a long-standing free open-source checker with limited current maintenance.
- Third-party descriptions of an accessibilitychecker.org free tier ("two URLs per day") conflict with the vendor page, which only describes a 7-day trial.
