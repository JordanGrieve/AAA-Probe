# Business model, pricing, positioning, security and operations for a small URL-scanning accessibility SaaS ("Probe")

Research date: 15 November 2026. Prices are in USD unless stated. "Primary" means read from the vendor's own page in this session; "secondary" means an aggregator or blog reported it and it was not confirmed on the vendor's page. Anything in an Inferences block is the researcher's reasoning, not a sourced fact. Anything in a Gaps block could not be verified in this session. Link note: four links were normalised from mirror or preview hosts returned by search to the canonical host and were not re-opened: plausible.io (two blog posts), chromatic.com/docs/accessibility, developers.cloudflare.com (WAF fake-bot troubleshooting) and www.ftc.gov (April 2025 press release).

## 1. Business model options and comparable price points

### Takeaway
The verified comparables cluster around three price shapes: prepaid credits at 2.5 to 4 US cents per page (WAVE API), monthly render bundles at roughly 0.5 to 0.9 cents per render (ScreenshotOne, Checkly browser runs), and per-monitored-page subscriptions at roughly 45 to 50 cents per page per month at entry tiers (Pope Tech). A free tier of about 100 units per month or 25 pages is the norm across all three shapes.

### Cited Findings
Accessibility APIs and monitoring (primary, read 15 Nov 2026):
- WAVE API sells prepaid credits: 250 to 999 credits at $0.04 each (minimum purchase 250 credits, $10), 1,000 to 9,999 at $0.03, 10,000+ at $0.025. A basic one-page analysis costs 1 credit; richer report types cost 2 or 3 credits. New accounts get 100 free credits. A stand-alone installable licence is also sold (no public price). — [WebAIM WAVE API](https://wave.webaim.org/api/)
- Pope Tech (WAVE-powered monitoring) prices by page tier, not by seat: Free = up to 25 pages, 1 website, 2 users, monthly scan of a 25-page sample with unlimited rescans; Team = from $25/mo billed annually ($30 monthly) for the 50-page tier, tiers up to 500 pages, unlimited users and websites; Business Plus = from $225/mo annually ($270 monthly) for the 500-page tier; Professional = from $400/mo annually at 500 pages; Enterprise and "Resellers and Agencies" are quote-only. — [Pope Tech pricing](https://pope.tech/pricing/)

Per-render browser APIs (primary, read 15 Nov 2026):
- ScreenshotOne: Basic $17/mo for 2,000 screenshots (overage $0.009), Growth $79/mo for 10,000 (overage $0.006), Scale $259/mo for 50,000 (overage $0.004); 100 free screenshots per month; annual billing gives two months free. Failed renders and cached results are not billed; overage is opt-in and capped by a user-set hard limit. — [ScreenshotOne pricing](https://screenshotone.com/pricing/)
- Checkly (synthetic monitoring running Playwright): Hobby $0 with 1,000 browser check runs and 10,000 API check runs per month, hard-capped, 1 seat; Starter $24/mo billed annually with 3,000 browser runs and 3 seats, overage $6.50 per 1,000 browser runs; Team $64/mo billed annually with 12,000 browser runs and 10 seats, overage $6.25 per 1,000 browser runs. — [Checkly pricing](https://www.checklyhq.com/pricing/)

Per-render browser APIs (secondary, conflicting, dated June to October 2026 by the sources):
- Urlbox: entry "Lo-Fi" about $19/mo for 2,000 renders, "Hi-Fi" about $49 for 5,000, Business about $495 base plus $3 per 1,000 renders; one source says no free tier, another says a 7-day trial. — [site-shot.com comparison](https://www.site-shot.com/blog/best-urlbox-alternatives-2026/); [dev.to comparison](https://dev.to/custodiaadmin/screenshot-api-pricing-compared-pagebolt-vs-screenshotone-vs-urlbox-vs-capturekit-2026-13fh)
- ApiFlash: 100 free per month, entry paid plan about $7/mo for 1,000 renders; public pricing stops at 100,000 per month. — [site-shot.com comparison](https://www.site-shot.com/blog/best-apiflash-alternatives-2026/)

Performance monitoring and visual testing (secondary only; aggregators disagree with each other):
- DebugBear: aggregator figures range from "$49/month" starting price to tiers of 125 / 249 / 899 per month with no currency stated. The vendor pricing page returned no plan content to the fetch tool. — [toolradar DebugBear](https://toolradar.com/tools/debugbear/pricing); [DebugBear pricing page (not readable)](https://www.debugbear.com/pricing)
- Calibre: a $350/month tier is listed by two aggregators under different plan names. — [toolradar Calibre](https://toolradar.com/tools/calibre/pricing)
- SpeedCurve: entry price reported variously as $20, $90 and about $114 per month. — [toolradar SpeedCurve](https://toolradar.com/tools/speedcurve/pricing); [subger SpeedCurve](https://subger.com/en/service/speedcurve)
- Chromatic: free tier 5,000 snapshots per month; paid entry reported as $149 or $179/mo for 35,000 snapshots; a Pro tier reported as $349 (75,000 snapshots) or $399. — [subger Chromatic](https://subger.com/en/service/chromatic); [toolradar Chromatic](https://toolradar.com/tools/chromatic/pricing); [PricingSaaS Chromatic](https://pricingsaas.com/companies/chromatic)
- Percy: free plan with 5,000 snapshots, unlimited users and projects; paid Team reported as $399/mo by one aggregator and "sales-quoted" by another. — [toolradar Percy](https://toolradar.com/tools/percy/pricing)
- Polypane (per-seat developer browser): reported as from $10/month billed yearly (May 2026 snapshot); another snapshot shows "contact sales". — [spotsaas Polypane](https://www.spotsaas.com/product/polypane/pricing)
- Stark (per-seat design and accessibility tooling): entry reported as $16.50 per user per month (checked October 2026 by the aggregator), older figure $12. — [toolradar Stark](https://toolradar.com/tools/stark/pricing)

Growth evidence for solo and small comparables:
- ScreenshotOne was launched May 2022 by one bootstrapped founder with no employees. Reported milestones: about $12K MRR with 280 customers (Starter Story segment), $10K MRR in September 2024 (one source), founder's own Indie Hackers post "over 800 paying customers ... over $25k MRR", and a third-party teardown putting it at $32K MRR across 1,000+ paying customers with 100M+ API requests served, with growth stalled at about $3K new MRR against 9% churn. — [Indie Hackers post](https://www.indiehackers.com/post/hitting-25k-mrr-by-making-his-goals-less-ambitious-jQRZDnzwm8DFAaS4Xrq0); [Superframeworks case study](https://superframeworks.com/case-study/screenshotone); [Superframeworks $13K MRR write-up](https://superframeworks.beehiiv.com/p/13k-mrr-simple-screenshot-api)
- Plausible Analytics (open source, hosted paid tier) was bootstrapped, moved its licence to AGPL in October 2020, reported $17,550 MRR in a founder post, passed $1M ARR in 2022 and is reported (as an estimate) at about $3.1M ARR in late 2024; subscriptions to the hosted service are the revenue source. — [Plausible: open source SaaS](https://plausible.io/blog/open-source-saas); [Plausible: bootstrapping SaaS](https://plausible.io/blog/bootstrapping-saas); [Churnkey interview](https://churnkey.co/subscription-heroes/how-plausible-grew-to-1m-arr-without-ads-or-investors-marko-saric-co-founder-of-plausible/)
- Chromatic sells accessibility regression testing on the same snapshot unit as visual tests, with a per-story baseline of violations. — [Chromatic accessibility docs](https://www.chromatic.com/docs/accessibility)
- ESLint maintainers have said donations do not fund full-time maintenance, a data point on pure-donation open source. — [WP Tavern](https://wptavern.com/eslint-maintainers-share-challenges-of-funding-open-source-utilities-through-sponsorship)

### Inferences
- Implied per-unit prices from the primary figures: WAVE $0.025 to $0.04 per page scan; ScreenshotOne $0.0085 (Basic) falling to $0.0052 (Scale) per render; Checkly $0.008 per included browser run on Starter and $0.0062 to $0.0065 on overage; Pope Tech $0.50 per monitored page per month at the 50-page tier and $0.45 at the 500-page Business Plus tier, with unlimited rescans.
- Accessibility scans command roughly 3 to 8 times the per-unit price of a plain screenshot (WAVE versus ScreenshotOne), which suggests the value is in the analysis, not the render. Probe's computed fixes sit on the analysis side.
- Per-seat pricing (Polypane, Stark) fits desktop or design tools used daily by a person. A URL scanner with no accounts in v1 has no natural seat, so page, scan or repository are the plausible units. Per-repository CI pricing was not found at any comparable in this session; Chromatic and Percy both meter snapshots instead.
- Model options ranked by fit to the stated scope: (a) free public scanner with rate limits as lead generation, plus (b) prepaid credits or a small monthly bundle for the API, is the lowest-complexity pairing and mirrors WAVE exactly; (c) per-monitored-page subscription needs scheduling, accounts, history and alerting, which is a second product; (d) agency or white-label is quote-only even at Pope Tech, implying it is sales-led.
- Open-core with a hosted tier worked for Plausible partly because self-hosting analytics is a real chore. Self-hosting a Playwright scanner is also a chore (sandboxing, patching, SSRF), which supports the same split, but Plausible had two people and a strong content engine; one data point does not make it typical.

### Gaps
- Primary prices for DebugBear, Calibre, SpeedCurve, Urlbox, ApiFlash, Polypane, Stark, Chromatic and Percy were not confirmed; all figures above for those are aggregator-reported and inconsistent.
- No data found on Siteimprove pricing (quote-only, as far as the researcher knows), on Unlighthouse or Lighthouse CI monetisation (both are free open source, as far as the researcher knows), or on Sentry's early open-core revenue path.
- No evidence gathered on Shopify App Store economics for accessibility apps, or on per-repository CI pricing anywhere.
- Pa11y's funding position could not be verified; search found only that it is open source (LGPL-3.0 per one listing) with a volunteer contributor structure. — [pa11y.org](https://pa11y.org/)
- WAVE's "Subscription API" terms are referenced on the page but not priced there.

## 2. Unit economics

### Takeaway
At list Fargate prices a 30 to 60 second scan on 1 vCPU and 2 GB costs well under a tenth of a US cent of compute, so every verified market price (0.5 to 4 cents per unit) carries a very high gross margin on compute alone. The real costs are idle capacity, failed and retried scans, free-tier abuse, and founder time.

### Cited Findings
- Fargate Linux x86 on-demand in us-east-1 is reported at $0.04048 per vCPU-hour and $0.004445 per GB-hour, billed per second with a one-minute minimum; Graviton about 20% lower ($0.03238 and $0.00356); Fargate Spot roughly $0.0124 per vCPU-hour and $0.00137 per GB-hour (2025-dated source); 20 GB ephemeral storage included. These are from secondary sources that state they match AWS list prices; the AWS page itself was not read. — [AWS Fargate pricing (official, not read)](https://aws.amazon.com/fargate/pricing/); [Vantage](https://vantage.sh/blog/fargate-pricing); [FactualMinds 2026](https://www.factualminds.com/blog/amazon-fargate-ecs-task-pricing-2026/)
- ScreenshotOne does not bill failed renders or cache hits and caps overage at a user-set limit. — [ScreenshotOne pricing](https://screenshotone.com/pricing/)
- Checkly hard-caps its free plan (checks stop) instead of billing overage. — [Checkly pricing](https://www.checklyhq.com/pricing/)
- Pope Tech sells "unlimited rescanning within your page tier", i.e. it prices the monitored page, not the scan. — [Pope Tech pricing](https://pope.tech/pricing/)

### Inferences
- Worked compute cost (researcher's arithmetic on the figures above): 1 vCPU + 2 GB on-demand = $0.0494 per hour = $0.00082 per busy minute. A 30-second scan is about $0.0004; a 60-second scan about $0.0008. On Spot the same minute is about $0.00025. At 30% worker utilisation the effective on-demand cost is roughly $0.0014 to $0.0027 per scan. The one-minute billing minimum only matters if a task is launched per scan; a long-lived worker pulling from the queue avoids it.
- Against those costs, a WAVE-level price of $0.025 to $0.04 per page is roughly 10 to 100 times compute cost; a screenshot-API-level price of $0.005 to $0.009 is roughly 2 to 20 times. Compute gross margin is therefore above 80% at almost any price in the observed range, provided utilisation is not tiny.
- The fixed floor is what matters for a solo product: one always-on small Fargate worker (about $36/month on-demand for 1 vCPU and 2 GB by the same arithmetic), an RDS Postgres instance, a load balancer and NAT or egress proxy will likely cost more per month than all per-scan compute until volume is meaningful. At $17 to $25 entry plans, a handful of paying customers covers infrastructure.
- A sustainable starting grid consistent with comparables: free 25 to 100 page scans per month; prepaid credits around $0.02 to $0.04 per page for API use; or a bundle near $19 to $29 per month for 2,000 to 3,000 page scans; per-monitored-page pricing near $0.25 to $0.50 per page per month if monitoring is ever added. These are derived from the comparables, not from evidence about Probe's own demand.
- Unlimited rescans are affordable only with a fair-use cap or a per-page-per-day limit; Pope Tech's model shows customers accept page-count tiers.

### Gaps
- No vendor publishes its gross margin or cost per render; "target margin" figures for browser APIs were not found. The margin conclusion is arithmetic, not documented practice.
- AWS list prices were not read from the AWS page; data transfer, NAT gateway, ALB, RDS and CloudWatch costs were not priced.
- No data on typical scan duration for axe-core plus custom probes on real pages; 30 to 60 seconds is an assumption.

## 3. Positioning: developer tool versus compliance platform versus overlay

### Takeaway
The accessibility community's line is clear and documented: no automated tool can make or certify a site compliant, and vendors who claim otherwise have been publicly rejected by more than a thousand practitioners and fined by the FTC. Credible wording states what the tool tests, with which engine and version, and what share of problems automation can find at all.

### Cited Findings
- The Overlay Fact Sheet states that no overlay can make a site fully compliant with an accessibility standard, that claims of automatic or immediate compliance are deceptive, and that signatories will not promote or integrate products marketing automated compliance. The sign-on list was numbered to 1,048 entries when read. It also notes privacy risk when tools detect assistive technology. — [Overlay Fact Sheet](https://overlayfactsheet.com/en/)
- The Fact Sheet cites the WebAIM practitioner survey: 67% of all respondents and 72% of respondents with disabilities rated overlays not at all or not very effective; 2.4% of respondents with disabilities rated them very effective. — [Overlay Fact Sheet](https://overlayfactsheet.com/en/)
- The FTC announced a proposed order against accessiBe on 3 January 2025 and approved the final order in April 2025 by a 3-0 vote: $1 million payment, a bar on claiming automated products can make or keep any website WCAG-compliant without evidence, a bar on presenting paid reviews as independent (one cited review cost $1,900 and was vendor-approved), and a 20-year order with annual compliance reports. — [FTC press release](https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million); [TechCrunch](https://techcrunch.com/2025/01/03/ftc-orders-ai-accessibility-startup-accessibe-to-pay-1m-for-misleading-advertising); [Hunton](https://hunton.com/hunton-retail-law-resource/ai-company-required-to-pay-1-million-for-falsely-touting-capabilities-of-web-accessibility-solution)
- Karl Groves' newsletter framed the FTC action as overlays' false claims "finally" getting their due. — [AFixt newsletter](https://buttondown.com/afixt/archive/overlays-false-claims-finally-get-their-due)
- Deque's own study (March 2021; 2,000+ audits, 13,000+ pages, nearly 300,000 issues) reports automated axe-core testing found 57.38% of issues by volume, rising to 80.39% with its guided tests. This is a vendor study counting issue instances, not success criteria. — [Deque blog](https://www.deque.com/blog/automated-testing-study-identifies-57-percent-of-digital-accessibility-issues); [Deque coverage report](https://www.deque.com/automated-accessibility-testing-coverage/)
- A commenter quoted on the Fact Sheet puts automated detection at "no more than 30%"; this is an unverified individual claim, shown here only to illustrate the range of numbers in circulation. — [Overlay Fact Sheet](https://overlayfactsheet.com/en/)

### Inferences
- Damaging wording: "compliant", "ADA/EAA compliant", "guarantee", "certified", "100% accessible", "fix in one click", "AI-powered compliance", any score presented as a conformance level, and paid reviews. Credible wording: "automated checks for a subset of WCAG 2.2 A/AA/AAA", "passing these checks does not mean the page is accessible", "X needs manual review", naming axe-core and its version, publishing the rule list, linking each finding to the success criterion and to the rule source.
- "AAA" in the product name invites the reading that the tool certifies AAA conformance. The report and marketing should say explicitly that it reports AAA-level checks (for example 7:1 contrast) and does not assess AAA conformance.
- A badge is the highest-risk feature for trust: a badge reading "Accessible" or "WCAG AA" is functionally a compliance claim. A badge reading "0 automated violations (axe-core 4.x), scanned <date>" with a link to the report is defensible.
- Computed fixes are a differentiator from overlays precisely because they change the source (a hex value, a CSS rule), which is the remedy the Fact Sheet signatories advocate; saying so plainly is consistent with community expectations.
- Probe modifies nothing on the scanned site and detects no assistive technology, so the overlay privacy objection does not apply; worth stating.

### Gaps
- Specific posts by Adrian Roselli, Eric Bailey and Sheri Byrne-Haber on tool marketing were not retrieved; their positions are represented only through the Fact Sheet they are associated with. Not verified individually.
- No source found that states community expectations about involving disabled people in a testing tool's development (as distinct from audits); this is a widely held norm in the researcher's understanding but is unsourced here.
- No independent (non-vendor) measurement of automated coverage was retrieved.

## 4. Distribution channels

### Takeaway
Hard evidence on channel effectiveness for this category was thin in this session. The documented solo comparables grew through search-driven content and open source reputation, not launches; treat launch-day channels as one-off spikes and treat the rest of this section as weakly evidenced.

### Cited Findings
- Plausible attributes its growth to being open source and to publishing content, reaching $1M ARR in 2022 with no ads or investors. — [Plausible: open source SaaS](https://plausible.io/blog/open-source-saas); [Churnkey interview](https://churnkey.co/subscription-heroes/how-plausible-grew-to-1m-arr-without-ads-or-investors-marko-saric-co-founder-of-plausible/)
- ScreenshotOne took from May 2022 to September 2024 to reach $10K MRR as a solo product. — [Superframeworks case study](https://superframeworks.com/case-study/screenshotone)
- Cypress documents blocking pull requests on accessibility results as a product feature, and Chromatic ships accessibility regression checks inside its existing PR workflow, showing incumbents already occupy the PR check surface. — [Cypress docs](https://docs.cypress.io/accessibility/block-pull-requests); [Chromatic accessibility docs](https://www.chromatic.com/docs/accessibility)
- Small open source projects already implement "axe diff between baseline and candidate, fail on new violations, comment on the PR" as GitHub Actions. — [a11y-delta](https://awesome.ecosyste.ms/projects/github.com%2Faks-builds%2Fa11y-delta)

### Inferences
- Shareable report permalinks and badges are the only channels where each use of the product creates a public page that links back; for a no-accounts v1 they are the natural growth loop, subject to the legal cautions in section 8.
- Free single-purpose tools (contrast fixer giving the nearest passing hex, px-to-rem converter, target-size checker) match Probe's computed-fix features and are plausible SEO entry points; this is reasoning from the feature set, not from measured results.
- A GitHub Action plus an npm or PyPI CLI gives distribution that does not depend on the hosted service being trusted with URLs, and suits scanning localhost or preview builds from inside CI.

### Gaps
- No data found on install counts or conversion for accessibility Actions in GitHub Marketplace, on browser extension conversion, on Vercel or Netlify integration adoption, on Shopify App Store performance, or on Show HN and Product Hunt outcomes for comparable tools.
- No evidence gathered on A11y Slack or the WebAIM mailing list as acquisition channels, or on their norms about self-promotion.

## 5. Solo-founder evidence, billing and UK tax

### Takeaway
Most independent SaaS products earn very little, and the one closely comparable solo browser-API business took over two years to reach $10K MRR. For a UK seller, a merchant of record costs about 5% + 50 cents per transaction against Stripe's roughly 2.9% + 30 cents, in exchange for taking over worldwide VAT and sales tax.

### Cited Findings
- MicroConf's State of Independent SaaS is the main survey of bootstrapped SaaS (about 700 responses in the 2024 edition); the 2021 edition found over half of respondents under $10K MRR. — [MicroConf report](https://microconf.com/saas-this-year); [Indie Hackers summary of 2021 report](https://www.indiehackers.com/post/the-2021-state-of-independent-saas-report-d010d8124b)
- A third-party dataset of 3,787 revenue-generating indie SaaS products reports a median of about $145 MRR, with B2B at about $198. This is an aggregator dataset, not a survey, and is self-selected. — [BigIdeasDB](https://bigideasdb.com/state-of-indie-saas-revenue-2026)
- ScreenshotOne's founder attributes reaching $25K+ MRR to making goals less ambitious; a later teardown describes a plateau near $32K to $33K MRR driven by 9% churn. — [Indie Hackers post](https://www.indiehackers.com/post/hitting-25k-mrr-by-making-his-goals-less-ambitious-jQRZDnzwm8DFAaS4Xrq0); [Superframeworks case study](https://superframeworks.com/case-study/screenshotone)
- Fees (secondary, September to October 2026): Paddle 5% + $0.50 as merchant of record covering tax in 200+ jurisdictions; Lemon Squeezy the same headline rate, with sources disagreeing on whether it is being folded into Stripe; Polar reported at 5% + 50 cents on Starter, with a $20/month Pro plan at 3.8% + 40 cents, and one source saying Polar raised its rate; Stripe 2.9% + $0.30 plus about 0.5% for Stripe Tax, and Stripe's own merchant-of-record product "Managed Payments" announced January 2026. — [Flavio Copes fee comparison](https://flaviocopes.com/payment-provider-fees/); [alexcloudstar MoR 2026](https://alexcloudstar.com/md/blog/merchant-of-record-indie-saas-2026/); [dev.to comparison](https://dev.to/jettfu/stripe-vs-paddle-vs-lemon-squeezy-fee-comparison-2026-2c77)
- With a merchant of record the provider's name appears on receipts and it controls refund policy and parts of the checkout. — [alexcloudstar MoR 2026](https://alexcloudstar.com/md/blog/merchant-of-record-indie-saas-2026/)
- UK VAT registration is mandatory once taxable turnover exceeds £90,000 in a rolling 12 months; the threshold has been £90,000 since 1 April 2024 and is reported as unchanged from April 2026. — [Avalara UK VAT registration](https://www.avalara.com/gb/en-gb/vatlive/country-guides/europe/uk/uk-vat-registration.html); [AVASK 2026](https://avask.com/blog/uk-vat-threshold-2026/)
- For B2C digital services sold into the EU, a €10,000 EU-wide annual threshold is reported, with OSS as the reporting route. — [AVASK checklist](https://avask.com/blog/do-i-need-to-register-for-vat/)

### Inferences
- The €10,000 EU threshold is, in the researcher's understanding, available only to EU-established sellers, so a UK seller would owe EU VAT on B2C digital sales from the first sale (via the non-Union OSS). The search result did not make this distinction; treat as unverified and confirm with an accountant or HMRC/EU guidance. If correct, it is the strongest argument for a merchant of record from day one.
- On a $19 plan, 5% + $0.50 is $1.45 (7.6%) versus Stripe's $0.85 (4.5%) before Stripe Tax; the difference is about 60 cents per transaction, small against the time cost of multi-country VAT registration and filing for a solo founder.
- A merchant of record sells to the customer in its own name, so below the UK threshold the founder's own VAT position is simpler (the founder supplies the MoR, B2B). Confirm the invoicing direction with the chosen provider.
- Sequencing implied by the comparables: ship the free scanner and report first; add API keys (an "account" can be just an email plus key) when someone asks for volume; add billing only when free limits are being hit. WAVE's model (100 free credits, then prepaid credits by card) needs no subscription logic at all.
- Portfolio or open-source framing has a real advantage here: the accessibility community values open engines and transparent rules (section 3), and an unfunded open tool does not need the abuse controls, billing and support load of a hosted business. The cost is that a public hosted scanner still carries all the security and legal exposure in sections 7 and 8 whether or not it earns money.

### Gaps
- Time-to-first-revenue and solo-founder median figures from the MicroConf report itself were not retrieved; the report was not opened.
- Common failure reasons for indie SaaS were not sourced; none are asserted here.
- HMRC primary pages were not read. Lemon Squeezy's current status and Polar's current rate are disputed between sources. Merchant-of-record acceptance policies for "website scanning" products were not checked.

## 6. CI integration design

### Takeaway
"Fail only on new violations" is implemented everywhere as a stored baseline plus a stable fingerprint per finding (rule ID, page, selector hash), diffed against the candidate run. GitHub code scanning offers this natively through SARIF `partialFingerprints`, but SARIF is file-and-line oriented and maps poorly to findings on a rendered URL.

### Cited Findings
- Chromatic's accessibility regression model: a baseline is the set of violations recorded for a story; later snapshots are compared with it to flag new violations or confirm fixes. — [Chromatic accessibility docs](https://www.chromatic.com/docs/accessibility)
- A published gate recipe builds the identity key from scanner, rule ID, page URL and selector; a commercial actor diffs on rule ID plus a SHA-256 of the selector; a small open source Action runs axe-core on baseline and candidate and fails on new violations with a PR comment. — [Tessl a11y-violation-gate](https://tessl.io/registry/testland/a11y-violation-gate/files/references/gate-implementation.md); [Apify WCAG regression diff auditor](https://apify.com/enfex/wcag-regression-diff-auditor.md); [a11y-delta](https://awesome.ecosyste.ms/projects/github.com%2Faks-builds%2Fa11y-delta)
- Cypress Accessibility documents blocking pull requests from its results. — [Cypress docs](https://docs.cypress.io/accessibility/block-pull-requests)
- GitHub uses SARIF `partialFingerprints` to decide that two results are the same across runs; `ruleId` and file path must stay stable or a new alert is opened and the old one closed. With the `upload-sarif` action GitHub will try to compute fingerprints from source files; with the REST API the tool should compute them or duplicates may appear. — [GitHub SARIF support](https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning)
- SARIF upload limits: 10 MB gzip, 20 runs per file, 25,000 results per run (top 5,000 shown), version must be 2.1.0; each result needs a `physicalLocation` with an artifact URI and region. — [GitHub SARIF support](https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning)
- Code scanning alerts appear on a pull request only when every line the alert identifies is in the PR diff and was added or edited. — [GitHub SARIF support](https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning)

### Inferences
- Because axe findings are located by URL and CSS selector, not by file and line, SARIF alerts will rarely satisfy GitHub's "lines are in the diff" rule, so they will show in the Security tab but not as inline PR annotations. A PR comment plus a check run (pass or fail with a summary) is the more useful primary output; SARIF is a secondary export.
- Selector-based fingerprints are brittle: generated class names (CSS modules, Tailwind JIT, hashed IDs) and DOM reordering change the selector without changing the defect. More stable inputs are rule ID + normalised URL path + a hash of a normalised element signature (tag, role, accessible name, stable attributes) + for contrast findings the colour pair. Matching should tolerate a count change (10 identical failures becoming 11) by comparing per-fingerprint counts.
- Flaky findings need handling before the diff: run the page twice and treat only findings present in both runs as new, or classify axe "incomplete" results as non-blocking. A new finding caused by an engine upgrade must not fail a PR, so the baseline must store the engine version and be regenerated when it changes.
- Baseline storage choices: a committed file in the repo (simple, reviewable, no service state), or the scan of the default branch stored server-side and keyed by repo and URL (needs accounts). The first fits a no-accounts v1.
- An Action using the workflow's `GITHUB_TOKEN` can post comments and set its own job status with no App to register; a GitHub App is only needed for checks that run outside the user's workflow or for a managed service. This is the researcher's understanding of GitHub's model and was not confirmed in this session.
- For preview deployments, the hosted scanner can only reach public URLs. Password-protected previews need either a bypass header or token passed as a secret (Vercel and Netlify both have protection-bypass mechanisms, per the researcher's understanding), or the scan must run inside the CI runner. Accepting customer secrets into a no-accounts hosted service is a large step up in responsibility; running the engine in the runner avoids it.

### Gaps
- GitHub plan requirements for code scanning on private repositories were not on the page read.
- Check-runs API, GitHub App versus Action permissions, and Vercel/Netlify preview protection bypass were not looked up; statements about them above are unverified.
- How Deque's axe Linter, Lighthouse CI assertions or Pa11y CI thresholds handle baselines was not retrieved.

## 7. Security for a public URL-fetching browser service

### Takeaway
A browser that loads attacker-chosen pages is an SSRF primitive by design, and checking the submitted URL's IP once is not enough: every request the page makes, every redirect and every DNS re-resolution must be checked at connect time, ideally by an egress proxy or network policy outside the browser. Playwright's own documentation says its Docker image is not recommended for visiting untrusted sites and that running as root disables Chromium's sandbox.

### Cited Findings
OWASP guidance for services that must fetch arbitrary external hosts:
- Verify that every resolved address (A and AAAA) is public, after normalising IPv4-mapped (`::ffff:0:0/96`) and NAT64 (`64:ff9b::/96`) forms to IPv4. Block at least: cloud metadata (`169.254.169.254`, `fd00:ec2::254`, `metadata.google.internal`), loopback (`127.0.0.0/8`, `0.0.0.0/8`, `::1`), RFC 1918 ranges, link-local `169.254.0.0/16` (which contains the ECS endpoint `169.254.170.2` and EKS Pod Identity `169.254.170.23`) and `fe80::/10`, IPv6 unique local `fc00::/7`, and multicast. — [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- A DNS check before connecting does not stop rebinding because the second lookup can differ; connect only to the validated IP while keeping the original hostname for Host, SNI and certificate checks, and apply the same policy to retries. — [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- Allow only http and https; disable or re-validate redirects; reject URLs that different parsers read differently (example given: `http://example.com\@evil.com`); deny-lists are described as bypass-prone, so add network-layer egress restriction and segregation. Enforce IMDSv2 as defence in depth. — [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)

Headless-browser specifics:
- Rendering untrusted pages in a real browser is framed as an SSRF primitive that has to be designed for from the start. — [modpagespeed.com](https://modpagespeed.com/blog/air-gapped-headless-fetch-ssrf-pinning/)
- Recommended practice from a practitioner write-up: re-check every request inside the browser's interception handler, and wrap the handler in try/catch that denies on error, because a handler that throws may let the request through. — [dev.to two-layer guard](https://dev.to/mihail_147bfaf4bbb8ec9949/your-url-fetching-service-is-an-ssrf-engine-heres-the-two-layer-guard-we-shipped-5ck9)
- Stripe's Smokescreen is described as an open source Go CONNECT proxy that validates the destination IP at connection time after resolving DNS itself, which closes the rebinding window at the egress point. — [unveilscan SSRF defence in depth](https://unveilscan.unveiltech.com/blog/ssrf-defense.html)
- One researcher's rebinding test against headless Chrome was blocked by Chrome's Private Network Access checks when targeting the GCP metadata endpoint, but worked in a desktop browser, so behaviour depends on Chrome version and configuration. — [unsecure.sh write-up](https://unsecure-sh.pages.dev/blog/xss-ssrf-dns)
- Documented incidents: a Rendertron advisory where a crafted page made headless Chrome render internal sites and return them as screenshots; a 2026 Open WebUI advisory for SSRF to internal services through DNS rebinding in its Playwright web loader; and Ben Sadeghipour's DEF CON 27 talk on SSRF through PDF generators. The CVE identifiers quoted by secondary sources were not checked against NVD. — [Vulners (Rendertron)](https://vulners.com/search/tags/screenshot%20display); [Corgea advisory (Open WebUI)](https://corgea.com/advisories/vulnerabilities/CVE-2026-87996); [DEF CON 27 slides](https://www.slideshare.net/slideshow/def-con-27-ben-sadeghipour-owning-the-clout-through-ssrf-and-pdf-generators/231811007)

Sandboxing (Playwright Python Docker docs):
- The official image runs as root by default, which disables the Chromium sandbox; this is acceptable only for trusted code. For untrusted sites, run as a separate non-root user (`pwuser`) with the provided seccomp profile, which is Docker's default plus permission for user-namespace cloning (`clone`, `setns`, `unshare`). The docs state the image is "not recommended" for visiting untrusted websites. — [Playwright Docker docs](https://playwright.dev/python/docs/docker)
- `--init` is recommended to reap zombie processes; `--ipc=host` is recommended because Chromium can otherwise run out of memory and crash; `--cap-add=SYS_ADMIN` is suggested only for local troubleshooting. — [Playwright Docker docs](https://playwright.dev/python/docs/docker)

### Inferences
- Layered design for Probe (researcher's synthesis): (1) validate the submitted URL (scheme http/https only, parse once, reject credentials in URL, ports limited to 80/443 unless there is a reason); (2) force all browser traffic through an egress proxy that resolves DNS itself and denies non-public ranges at connect time (Smokescreen or equivalent) using Chromium's `--proxy-server`, which also covers subresources, redirects, iframes, fetch/XHR and WebSockets since they are all proxied; (3) keep Playwright request interception as a second layer and for resource-type blocking, failing closed; (4) put the worker task in a subnet whose security group and NACLs allow egress only to the proxy, so a proxy bypass (for example WebRTC/UDP) has nowhere to go; (5) give the worker task role no permissions beyond what a scan needs, so stolen task credentials are near worthless.
- The ECS credentials endpoint `169.254.170.2` is reachable from inside the task's network namespace, i.e. from the page's own requests, and returns task-role credentials at a relative URI. It is inside the link-local range OWASP lists, but the block must apply to requests made by the page, not only to the top-level URL. The researcher's understanding is that Fargate offers no host-level way to disable this endpoint, so proxying plus a minimal task role are the controls. Not verified in AWS documentation this session.
- Encodings such as decimal (`http://2130706433/`), octal and hex IPs, trailing dots, and mixed-case hosts are neutralised only if the check is made on the resolved socket address at connect time, not on the string. This follows from the OWASP rebinding guidance.
- Schemes to block at navigation and in-page: `file:`, `chrome:`, `view-source:`, `ftp:`, `data:` and `blob:` top-level navigations, `javascript:`; also downloads (set a context that rejects downloads) and new windows.
- WebRTC can emit UDP that bypasses an HTTP proxy; disabling non-proxied UDP via Chromium's WebRTC IP handling policy plus security-group egress rules that drop UDP is the belt-and-braces approach. Unverified against Chromium docs this session.
- On Fargate the operator cannot supply a custom seccomp profile or add capabilities in the way the Playwright docs describe for Docker (researcher's understanding, unverified). If so, Chromium's namespace sandbox may not start and the common workaround is `--no-sandbox`, which removes the main barrier between a renderer exploit and the container. Mitigations then are: one short-lived task or fresh browser process per scan, non-root user, read-only root filesystem, no secrets in the task environment, minimal task role, strict egress, and fast Chromium patching. This single point deserves a spike before committing to Fargate; ECS on EC2 or a microVM-based runner permits the proper sandbox.
- Resource exhaustion controls: hard wall-clock timeout per scan enforced from outside the browser (kill the process group, not just `browser.close()`), memory and CPU limits on the container, a cap on response bytes and request count via interception, block media and font downloads if not needed for checks, auto-dismiss dialogs, block service workers at context creation, no infinite-scroll interaction, fixed viewport, and a new browser context (or process) per scan so state never crosses scans.
- Chromium patching: Playwright pins a browser build per Playwright release, so "keeping Chromium patched" means a routine of bumping Playwright and rebuilding the image; pin axe-core independently so a browser security update does not silently change audit results.

### Gaps
- Stripe's Smokescreen repository and Chromium sandbox documentation were not read directly; descriptions are via secondary sources.
- Fargate's support for seccomp profiles, user namespaces and disabling the task credentials endpoint was not verified.
- No documented post-incident report from a screenshot or PDF API vendor (Urlbox, ScreenshotOne, Browserless) was found; incidents cited are advisories for open source components.
- Chrome Private Network Access status in current headless Chromium was not verified; do not rely on it as a control.

## 8. Abuse and legal exposure

### Takeaway
Documented regulatory guidance specific to accessibility scanners was not found; the nearest UK authority is the ICO's position on web scraping, which treats legitimate interests as the only workable lawful basis and expects transparency and a risk assessment. The practical exposure is abuse (being used as a proxy or load generator) and the retention and publication of third-party page content.

### Cited Findings
- The ICO's position from its generative AI consultation series: legitimate interests (Article 6(1)(f) UK GDPR) can be a lawful basis for collecting web-scraped personal data only if the three-part test is passed, and is in practice the only available basis for that activity. — [ICO lawful basis for web scraping](https://ico.org.uk/GenAILawfulBasis); [A&O Shearman summary](https://www.aoshearman.com/en/insights/ao-shearman-on-data/ico-publish-outcome-report-on-ai-consultation-series)
- Scraping is characterised as "invisible processing" where people are unaware their data is processed, with the ICO calling for better transparency; one law-firm summary says it is treated as high risk and calls for a data protection impact assessment. — [Slaughter and May](https://thelens.slaughterandmay.com/post/102jrw2/ico-gen-ai-consultation-response-5-things-you-need-to-know); [HCR Law](https://www.hcrlaw.com/news-and-insights/ico-guidance-on-generative-ai-key-findings-and-implications/)
- Cloudflare's documentation notes that a client whose user agent claims to be a known bot but whose source cannot be verified is flagged as a fake bot, and that such rules can block legitimate services. — [Cloudflare WAF troubleshooting](https://developers.cloudflare.com/waf/troubleshooting/fake-bot-managed-rules/)
- ScreenshotOne's public terms of billing show the abuse-relevant product choices of a comparable: a small free quota, per-minute request limits by plan (40 to 150 per minute), and opt-in overage with a hard cap. — [ScreenshotOne pricing](https://screenshotone.com/pricing/)

### Inferences
- The ICO guidance concerns bulk scraping for AI training, which is a different purpose and scale from a user-initiated single-page audit. It is the closest authority found, not a direct ruling. A scanner that stores page text, element HTML snippets and screenshots will incidentally capture personal data (names, photos, comments), so the founder is a controller for that stored copy. Proportionate steps: store the minimum (the failing element's snippet and a cropped screenshot, not the whole page), set a short retention period, publish a privacy notice naming legitimate interests and the retention period, write a short legitimate-interests assessment, and offer deletion on request.
- Abuse controls suited to a no-accounts service: per-IP and per-target-domain rate limits (the per-target limit is what prevents use as a DDoS amplifier), a global concurrency cap, a cap on pages per submission, a fixed sitemap depth (already in scope), no arbitrary headers/cookies/POST bodies from anonymous users, no raw HTML or full-page screenshot returned to anonymous callers (which removes most of the value as a proxy or scraper), and a challenge (Turnstile-style or proof-of-work) in front of the public form. API keys tied to an email are the natural next gate.
- Identification: a distinct user agent containing the product name and an info URL, a published page explaining what the scanner does, the source IP ranges, and an opt-out contact; honouring a per-domain blocklist. Do not impersonate a known bot's user agent (Cloudflare flags this). For a user-initiated single-page fetch, robots.txt is arguably not binding in the way it is for crawlers, but honouring `Disallow` for the scanner's own user-agent token when expanding from a sitemap is the conservative choice. No authoritative source on this was found.
- Public report permalinks about a third party's site: the lowest-risk design is unlisted, unguessable URLs with `noindex`, factual wording ("axe-core 4.x reported N violations of these rules on <date>") rather than judgments ("this site is inaccessible/illegal"), an expiry, and a removal route. A searchable public directory or leaderboard of other people's sites is where reputational complaints would come from. Statements of verifiable fact carry less defamation risk than opinionated labels, but this is general reasoning and not legal advice; no case or guidance on scanner reports was found.
- Copyright: storing and redistributing full screenshots of third-party pages is copying; cropped evidence of the failing element shown to the person who requested the audit is a much narrower use. No UK authority on this specific use was found.
- Terms of use should state: only scan sites you own or are authorised to test; no automated bulk use outside the API; results are automated checks and not a conformance statement or legal advice; reports may be removed on request.

### Gaps
- No ICO guidance on screenshots or on user-initiated scanning tools was found, and the effect of the Data (Use and Access) Act 2025 on the legitimate-interests analysis was not retrieved.
- No documented case of a scanner being used as a DDoS amplifier or sued over a public report was found.
- UK Computer Misuse Act exposure for scanning sites without authorisation was not researched.
- Nothing in this section is legal advice; a solicitor's review of terms and privacy notice is the appropriate check.

## 9. Reliability of headless-browser job systems

### Takeaway
A Postgres SKIP LOCKED queue is adequate at this scale; its known limits are dead-tuple bloat from high-churn updates and latency under many competing workers, not correctness. The harder reliability problems are deciding when a page is ready (Playwright itself discourages `networkidle`) and being blocked by bot protection when scanning from cloud IP ranges.

### Cited Findings
- `FOR UPDATE SKIP LOCKED` lets concurrent workers claim different rows without blocking and is the standard building block for Postgres work queues. — [2ndQuadrant](https://www.2ndquadrant.com/en/?p=9279)
- Queues that UPDATE and DELETE rows at high rates create dead tuples and depend on VACUUM keeping up; this is the critique motivating log-style designs such as PgQue. — [PgQue](https://github.com/NikolayS/pgque)
- One production-style benchmark reports SKIP LOCKED holding near RabbitMQ at 5,000 messages per second with latency degrading beyond that; single report, treat with caution. — [dev.to benchmark](https://dev.to/michael_sun_18a5c4c96768d/postgres-skip-locked-at-5k-messagessecond-vs-rabbitmq-our-production-benchmark-numbers-36h)
- pgmq implements SQS-style semantics in Postgres: a message not deleted or archived within its visibility timeout becomes visible again, with no separate reaper; it states API parity with SQS. A critique notes its retry is plain redelivery with no built-in backoff or max-attempts. — [pgmq](https://github.com/pgmq/pgmq); [PgQue](https://github.com/NikolayS/pgque)
- `networkidle` waits for 500 ms without network activity, so pages with continuous analytics or polling may never reach it; Biome ships a lint rule against it and Checkly's guide says it is discouraged, recommending waiting on specific elements or states instead. — [Biome noPlaywrightNetworkidle](https://biomejs.dev/linter/rules/no-playwright-networkidle); [Checkly navigation guide](https://www.checklyhq.com/learn/playwright/navigation)
- Bot protection commonly blocks headless Chrome from data-centre IPs with a plain 403 (Bot Fight Mode) or a challenge (Bot Management, indicated by a `cf-mitigated` header); headless defaults expose automation signals such as `navigator.webdriver`. Sources are scraping vendors. — [Browserless bot detection](https://www.browserless.io/blog/bot-detection); [ScrapingBee](https://www.scrapingbee.com/blog/bots-blocking-bots-in-llm-driven-browsers/)
- Cloudflare's verified-bot category covers search engines, monitoring services and similar; an unverified scanner is not exempt, and one vendor post reports a September 2026 Cloudflare default that blocks agents on ad-supported pages (not confirmed in Cloudflare's own docs). — [Cloudflare WAF troubleshooting](https://developers.cloudflare.com/waf/troubleshooting/fake-bot-managed-rules/); [BrowserAct](https://www.browseract.com/blog/ai-agent-cloudflare-fail-fix)

### Inferences
- Queue pattern for scans lasting tens of seconds: do not hold a transaction open for the job. Claim with a short transaction (`UPDATE ... SET status='running', locked_until=now()+interval, attempts=attempts+1 WHERE id IN (SELECT ... FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING`), extend `locked_until` by heartbeat, and have a sweeper return expired leases to the queue or mark them dead after N attempts. This is the lease/visibility-timeout model pgmq provides ready-made. At tens of thousands of scans a day, bloat is manageable with a partial index on pending rows and periodic deletion or partitioning of finished jobs.
- A scan that crashes the browser will be retried and may crash again; a max-attempts column and a dead state with the last error are essential, and retries must be idempotent (same audit ID, results written once).
- Move to SQS when the queue needs to scale independently of the database, when ECS autoscaling on queue depth is wanted (SQS metrics feed it directly), or when worker concurrency makes the claim query hot. Below that, one fewer service is the better trade for a solo developer. This is a judgment; no documented threshold was found.
- Readiness heuristic that avoids `networkidle`: wait for `load` (or `domcontentloaded` plus a cap), then `document.fonts.ready`, then a short DOM-quiet period using a MutationObserver with a hard ceiling, then run axe. Record in the audit which condition ended the wait. Cookie banners should be audited as found (they are part of what users meet) but flagged, since they can obscure content and change contrast results.
- Blocked pages must be a first-class result: detect status 403/429/503, challenge markers and near-empty DOMs, and return "could not audit: blocked by bot protection" instead of an audit of the challenge page, which would otherwise produce a confident and wrong report. Do not attempt evasion (stealth plugins, residential proxies, CAPTCHA solving); it conflicts with identifying the scanner honestly. The fallbacks are the site owner allow-listing the scanner's IPs or user agent, or running the engine locally/in CI.
- Sources of run-to-run differences to control: viewport and device scale, locale and timezone, reduced-motion setting, animations in progress when contrast is sampled, lazy-loaded content, A/B tests and personalisation, consent state, ads, and geo-dependent content. Fix what can be fixed (viewport, locale, emulate reduced motion, disable animations via injected CSS if the trade-off is documented) and store the configuration with the audit.

### Gaps
- Procrastinate and PgQueuer documentation, Crunchy Data's queue write-ups and 37signals' Solid Queue material were not retrieved; no claims about them are made.
- No source found on how existing accessibility scanners (WAVE, Pope Tech, Siteimprove) report bot-blocked pages.
- axe-core behaviour with running animations and "incomplete" colour-contrast results was not retrieved.

## 10. Accuracy and trust

### Takeaway
The only quantified accuracy claims found are Deque's own: 57.38% issue coverage in a 2021 vendor study and a design goal of no false positives. No tool was found publishing a measured false-positive rate, so a small tool that publishes its test fixtures and known limits would be doing more than the documented norm.

### Cited Findings
- Deque's coverage figure (57.38% of issues by volume, from 2,000+ audits, 13,000+ pages, about 300,000 issues, March 2021) counts issue instances, a framing Deque argues for over counting success criteria. — [Deque blog](https://www.deque.com/blog/automated-testing-study-identifies-57-percent-of-digital-accessibility-issues); [Deque coverage report PDF](https://accessibility.deque.com/hubfs/Accessibility-Coverage-Report.pdf)
- Deque states axe-core places great emphasis on not reporting false positives; "zero false positives" appears as a headline on its coverage page. This is a design principle stated by the vendor, not an independently measured rate. — [Deque coverage page](https://www.deque.com/automated-accessibility-testing-coverage/)
- The Overlay Fact Sheet's position that conformance means meeting every success criterion sets the standard against which any automated "pass" is incomplete. — [Overlay Fact Sheet](https://overlayfactsheet.com/en/)

### Inferences
- Probe's custom probes and computed fixes are the parts with no upstream test suite, so they carry the accuracy risk. A fix suggestion that is wrong (a "nearest passing colour" that fails when re-measured, or a hit-area snippet that does not reach the size threshold) is worse for trust than a missed finding. Every computed fix should be verified by re-running the check on the suggested value before it is shown.
- A credible accuracy practice for a solo tool: a public fixtures directory with pass/fail pages per custom rule; running W3C ACT test cases for any rule that maps to an ACT rule; a self-test page the service scans on every deploy; and a published "what we cannot detect" page. Contrast in particular has well-known undecidable cases (text over images and gradients, pseudo-elements, opacity stacking) which should be reported as "needs review", mirroring axe's "incomplete".
- Reports should separate three categories visibly: definite failures, needs manual review, and not tested. Summary numbers should never be the headline without that split.

### Gaps
- W3C ACT rules implementation reports for axe-core and other engines were not retrieved, so no statement is made about axe-core's ACT consistency.
- No published false-positive measurement from WAVE, Siteimprove, Pa11y/HTML_CodeSniffer or IBM Equal Access was found.
- How these tools test their own rules internally was not researched.

## 11. Scope reality check

### Takeaway
No build log or post-mortem from a comparable accessibility scanner was found in this session, so there is no documented evidence here on what took longest. What follows is inference from the security, reliability and legal findings above, and should be labelled as such in any report.

### Cited Findings
- The solo comparable ScreenshotOne needed about 28 months from launch (May 2022) to $10K MRR (September 2024), which bounds expectations for a per-render API run by one person. — [Superframeworks case study](https://superframeworks.com/case-study/screenshotone)
- Playwright's documentation that its image is not recommended for untrusted sites, and OWASP's list of SSRF controls for arbitrary-destination fetchers, indicate that hosting a public scanner is a distinct body of work from writing the audit engine. — [Playwright Docker docs](https://playwright.dev/python/docs/docker); [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- GitHub's SARIF requirements (physical file locations, fingerprints, PR display only for lines in the diff) show the CI integration is not a thin wrapper. — [GitHub SARIF support](https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning)

### Inferences
- Likely to take far longer than expected, in rough order (researcher's judgment): (1) egress control and sandboxing on Fargate, including the `--no-sandbox` question; (2) page readiness and determinism across real-world sites, which is open-ended; (3) blocked-page detection and honest failure states; (4) stable finding fingerprints for the "new violations only" diff; (5) correctness of computed fixes on edge cases (gradients, images, inherited opacity, `em`-based sizing, inline elements for hit areas); (6) abuse handling once the URL is public; (7) terms, privacy notice, retention and takedown handling; (8) billing and VAT if charging.
- The audit engine itself (axe-core in Playwright plus a results API) is the smallest part and is already commoditised by open source Actions; the differentiating work is the computed fixes, and the unavoidable work is items 1 to 3 and 6.
- A scope cut that removes most hosted risk: ship the engine first as a CLI and GitHub Action that runs in the user's own runner (no SSRF, no abuse, no third-party data storage, works on private previews), and add the hosted paste-a-URL scanner second with strict limits.

### Gaps
- No post-mortems or build logs from Pa11y, Unlighthouse, Polypane, DebugBear or similar were retrieved. Any claim about "what took longest" for those teams would be fabricated and is omitted.

## 12. Dependency risks: axe-core, WCAG and competing fixes

### Takeaway
WCAG 3.0 is still a Working Draft with no committed Recommendation date (the latest draft found is dated 10 September 2026) and W3C says it does not replace WCAG 2, so it is not a near-term risk. The nearer risks are axe-core rule changes altering results between versions and incumbents already shipping PR-level accessibility regression checks.

### Cited Findings
- WCAG 3.0 remains a Working Draft; W3C published a draft for review in March 2026 and an explainer note dated 10 September 2026. W3C states WCAG 3 does not supersede WCAG 2 and is not expected to be a completed standard for some years. — [W3C WAI news, March 2026](https://www.w3.org/WAI/news/2026-03-03/wcag3); [WCAG 3.0 explainer, 10 Sep 2026](https://www.w3.org/TR/2026/DNOTE-wcag-3.0-explainer-20260910/); [W3C WCAG 3 introduction](https://w3c.github.io/wai-website/standards-guidelines/wcag/wcag3-intro/)
- Timeline estimates conflict: one guide cites a candidate recommendation planned for Q4 2027, another says not before 2028; the Working Group said it would publish a projected timeline by April 2026, which was not located. — [AbilityNet](https://abilitynet.org.uk/resources/digital-accessibility/what-expect-wcag-30-web-content-accessibility-guidelines); [Deque on WCAG 3 outcomes](https://www.deque.com/blog/w3c-unveils-174-new-outcomes-for-wcag-3-0/)
- Deque reports W3C introduced 174 new outcomes in the WCAG 3.0 draft, indicating a different structure from WCAG 2 success criteria. — [Deque on WCAG 3 outcomes](https://www.deque.com/blog/w3c-unveils-174-new-outcomes-for-wcag-3-0/)
- Chromatic and Cypress already sell accessibility regression checks tied to pull requests, built on axe-core in Chromatic's case per its baseline model. — [Chromatic accessibility docs](https://www.chromatic.com/docs/accessibility); [Cypress docs](https://docs.cypress.io/accessibility/block-pull-requests)
- GitHub treats a changed `ruleId` as a new alert, which is the same mechanism by which an engine upgrade can make old findings look new. — [GitHub SARIF support](https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning)

### Inferences
- Pin axe-core to an exact version, store the engine version, rule-set tags, Chromium version and scan configuration on every audit, and treat an engine upgrade as a baseline-reset event in CI so that rule changes never fail a pull request. Show the engine version on every report and badge.
- Store findings keyed by axe rule ID and by WCAG success criterion separately, so a future mapping to WCAG 3 outcomes, or to EN 301 549 clauses, is a data migration and not a rewrite.
- The computed fixes are simple arithmetic (contrast search in a colour space, minimum target size, unit conversion) that an AI coding assistant or an incumbent can reproduce. They are a good wedge and a weak moat. Durable advantages for a small tool are more likely to be trust (open rules, honest limits), the PR workflow quality (low noise on "new only"), and being cheap and simple compared with compliance platforms.
- Dependence on axe-core's licence and governance: axe-core is open source under MPL 2.0 as far as the researcher knows (not verified this session), which permits use in a hosted service; confirm the licence obligations before distributing a bundled copy.

### Gaps
- axe-core's current version, release cadence and recent rule changes were not retrieved; the search returned nothing on axe-core 4.11.
- No evidence was gathered on whether large vendors or AI coding assistants already ship nearest-passing-colour or hit-area fixes; the competitive statement above is inference.
- The AG Working Group's projected WCAG 3 timeline was not found.
