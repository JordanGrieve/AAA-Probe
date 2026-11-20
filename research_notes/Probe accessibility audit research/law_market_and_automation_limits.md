# Legal and market drivers for web accessibility testing, and the limits of automated detection (state as of 15 November 2026)

Reader notes
- Background research, not legal advice.
- Verification tags used below: **[fetched]** = I read the page this session; **[search]** = taken from search-result summaries of the linked page, page itself not opened; **[recalled]** = from my own prior knowledge of the primary source at the URL given, not re-fetched this session, so check before quoting.
- Vendor blogs dominate the secondary coverage of this field. Where a figure comes from a vendor (Deque, Level Access, UsableNet, AudioEye, TestParty, Clym etc.) it is labelled as such.

## 1. European Accessibility Act (Directive (EU) 2019/882)

### Takeaway
The EAA has applied since 28 June 2025 to B2C ecommerce, consumer banking, ebooks, e-communications, AV media access and passenger transport services sold to EU consumers, with an exemption for service microenterprises (<10 staff AND ≤ EUR 2m turnover/balance sheet); it reaches UK and other non-EU sellers targeting EU consumers. Seventeen months in, enforcement is real but mostly regulators' information requests, complaints and NGO/private litigation: the first court order (Carrefour, France, June 2026) exists, but as of mid-2026 no confirmed monetary fine had been publicly reported. The presumption-of-conformity standard is still EN 301 549 v3.2.1 (WCAG 2.1 AA); v4.1.1 (WCAG 2.2 AA) was published 2 September 2026 but is not yet cited in the Official Journal.

### Cited Findings
Scope and dates (primary text)
- Member states had to transpose by 28 June 2022 and apply the measures from 28 June 2025 (Art. 31). **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)
- Services in scope (Art. 2(2)): electronic communications services; services providing access to audiovisual media; elements of air, bus, rail and waterborne passenger transport services (websites, apps, e-tickets, real-time travel information, self-service terminals); consumer banking services; e-books and dedicated software; and "e-commerce services". Products in scope (Art. 2(1)) include consumer computers and operating systems, payment terminals, ATMs, ticketing and check-in machines, smartphones, TV equipment and e-readers. **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)
- "E-commerce services" are defined as services provided at a distance, through websites and mobile-device-based services, by electronic means and at the individual request of a consumer, with a view to concluding a consumer contract (Art. 3(30)), i.e. B2C only; pure B2B sales are outside the definition. **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)
- Microenterprise exemption: microenterprises (fewer than 10 persons AND annual turnover or balance sheet total not exceeding EUR 2 million, Art. 3(23)) providing services are exempt from the accessibility requirements (Art. 4(5)). The exemption is for services; microenterprises making products get lighter documentation duties, not a full exemption. **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)
- Other carve-outs: "disproportionate burden" and "fundamental alteration" defences that must be assessed and documented (Art. 14, Annex VI); website content exemptions for pre-recorded time-based media and office file formats published before 28 June 2025, online maps, third-party content not funded/developed/controlled by the operator, and archives not updated after 28 June 2025 (Art. 2(4)). **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)
- Service providers must publish, in general terms and conditions or equivalent, information on how the service meets the accessibility requirements (Art. 13 and Annex V); this is the EAA's equivalent of an accessibility statement. **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)
- Transitional periods (Art. 32): until 28 June 2030 service providers may keep providing services using products lawfully used before 28 June 2025; service contracts agreed before 28 June 2025 may run unaltered until expiry but no later than 28 June 2030; member states may let self-service terminals lawfully in use before 28 June 2025 continue to the end of their economic life, max 20 years. These do not exempt a live ecommerce website that is still being updated. **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)
- Penalties are left to member states and must be "effective, proportionate and dissuasive" (Art. 30). **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)

Non-EU and UK businesses
- Level Access (vendor) summarises the scope as businesses with 10+ employees or EUR 2m+ turnover that sell covered products or services to EU consumers; the Dutch regulator ACM has sent information requests to ecommerce operators worldwide, including companies based outside the EU that sell to Dutch consumers. **[fetched]** — [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/)
- UK law firms state there is no equivalent UK law and none is proposed, but that UK businesses selling in-scope services to EU consumers are caught by the EAA. **[search]** — [Taylor Wessing, predictions 2026](https://www.taylorwessing.com/fr/interface/2025/predictions-2026/2026-bridging-the-accessibility-gap-through-new-laws-and-old); [Travers Smith](https://www.traverssmith.com/knowledge/knowledge-container/a-new-milestone-for-accessibility-the-european-accessibility-act-applies-tomorrow/)

Technical standard
- EN 301 549 v4.1.1 was published on 2 September 2026. It adds six WCAG 2.2 criteria (2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7, 3.3.8), reworks user-preference requirements, updates real-time communication/RTT (clause 6), and adds EAA mappings in annexes. **[fetched]** — [Deque, 8 Sep 2026](https://www.deque.com/blog/en-301-549-v4-1-1-is-final-what-changed-what-it-means-and-what-you-should-do/)
- It is not yet cited in the Official Journal; Deque's article originally expected citation around 30 November 2026 and was later updated to 22 January 2027. "When cited, it will become the harmonized standard that confers presumption of conformity." **[fetched]** — [Deque, 8 Sep 2026](https://www.deque.com/blog/en-301-549-v4-1-1-is-final-what-changed-what-it-means-and-what-you-should-do/)
- Formal adoption was 24 August 2026; until OJEU citation the legally recognised baseline for presumption of conformity remains v3.2.1 (WCAG 2.1 A/AA). **[search]** — [Davis Wright Tremaine, Sep 2026](https://www.dwt.com/insights/2026/09/european-accessibility-act-ict-standards-update); [NDA Ireland](https://nda.ie/news/en301549-published)
- Note: the EAA itself does not name WCAG or EN 301 549; Annex I states functional requirements (perceivable, operable, understandable, robust). Conformity with a harmonised standard cited in the OJEU gives a presumption of conformity (Art. 15). **[recalled]** — [Directive (EU) 2019/882, EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)

Penalty ceilings by member state (single vendor compilation; maxima, not fines imposed; verify against national law)
- Germany up to EUR 100,000 per violation (Bundesnetzagentur / market surveillance); France base EUR 7,500 per offence for legal entities, up to EUR 250,000 for repeats (ARCOM, ARCEP, DGCCRF, AMF, ACPR); Ireland up to EUR 60,000 plus possible criminal sanctions including up to 18 months' imprisonment on indictment (CCPC, ComReg, CBI, NTA); Netherlands EUR 900,000 or 10% of annual revenue (ACM); Spain up to EUR 1,000,000; Italy EUR 5,000–40,000 per violation, up to 5% of turnover (AgID); Sweden SEK 10m (PTS, Konsumentverket); Austria up to EUR 80,000; Belgium up to EUR 200,000; Poland about PLN 100,000; Finland up to EUR 150,000; Portugal up to EUR 44,890. **[fetched]** — [Clym, 4 Jun 2026](https://www.clym.io/blog/european-accessibility-act-fines-by-country)
- Conflict: Level Access gives Italy's maximum as "up to EUR 1 million" where Clym gives 5% of turnover / EUR 40,000 standard. **[fetched]** — [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/); [Clym](https://www.clym.io/blog/european-accessibility-act-fines-by-country)

Enforcement since 28 June 2025
- France: on 7 July 2025 four disability organisations served formal notice on Auchan, Carrefour, E.Leclerc and Picard; emergency injunction applications followed on 12 November 2025. In May 2026 the Auchan case was dismissed in summary proceedings (the court acknowledged non-conformity; NGOs are appealing to the Douai Court of Appeal). In June 2026 the Caen Judicial Court ordered Carrefour France to make carrefour.fr and its app fully accessible within six months with a daily penalty for delay; Carrefour said it met 71% of RGAA criteria and the judge held that "partial accessibility is not sufficient for compliance". **[fetched]** — [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/)
- Germany: ecommerce operators began receiving private warning letters (Abmahnungen) from law firms under unfair-competition law shortly after the BFSG took effect. **[fetched]** — [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/)
- Sweden: PTS opened its first ecommerce supervisory cases in October 2025 against larger Swedish retailers (home page, a product page, search); PTS had received 124 complaints, 110 about services (mostly e-retail sites). **[fetched]** — [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/)
- Netherlands: ACM took voluntary self-reports until 15 October 2025, then began testing non-responders; ACM said fines are "absolutely not the goal"; formal enforcement was expected in H2 2026. **[fetched]** — [Deque, 19 Dec 2025](https://www.deque.com/blog/early-signs-of-eaa-enforcement-across-europe/); [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/)
- Ireland: ComReg processed a consumer complaint against mobile operator Three. Czech Republic: authority plans to publish lists of non-compliant products and services. **[fetched]** — [Deque, 19 Dec 2025](https://www.deque.com/blog/early-signs-of-eaa-enforcement-across-europe/)
- Italy: AgID published guidelines in March 2026 and opened a public complaints platform; Austria's Sozialministeriumservice is auditing, handling complaints and opening proceedings. **[search]** — [disabilityworld.org EAA year-2 editorial](https://www.disabilityworld.org/articles/eaa-penalty-year-2/); [Eye-Able, 6 Jul 2026](https://eye-able.com/blog/digital-accessibility-austria-enforcement)
- "As of mid-2026 ... no monetary fines have been confirmed under any EAA-transposed national law." **[fetched]** — [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/)

### Inferences
- For a UK Shopify merchant the EAA test is practical, not geographic: more than 9 staff or more than EUR 2m turnover, plus selling to consumers in EU member states. A UK store that ships to the EU and is above the micro threshold is in scope; a UK-only store is not.
- The Carrefour ruling is the single most useful data point for Probe's honesty principle: a retailer claiming 71% conformance was still ordered to fix everything. Percent scores do not equal compliance in the eyes of a court.
- Germany's Abmahnung route and French NGO litigation mean private actors, not regulators, are the first-order risk, similar in shape (though not in volume) to US demand letters.
- Probe should report against both WCAG 2.1 AA (current harmonised baseline) and WCAG 2.2 AA (EN 301 549 v4.1.1, likely cited early 2027), and say which is which.

### Gaps
- I could not open EUR-Lex this session; all article-level statements are recalled from the directive text and should be checked against the linked primary before publication.
- Whether EN 301 549 v4.1.1 has been cited in the OJEU as of 15 November 2026: not confirmed; latest evidence (Sep 2026) says no, with an expected date slipping to January 2027.
- No verified record of a monetary fine after June 2026. Outcome of the E.Leclerc and Picard cases and of the Auchan appeal: not found.
- A reported European Commission first implementation report (April 2026) was mentioned by a vendor only; not verified.
- Exactly how a member-state authority would enforce against a UK company with no EU establishment is legally and practically unsettled; I found no reported case.
- Penalty figures come from one vendor table and conflict for Italy; not checked against national statutes.

## 2. United Kingdom

### Takeaway
UK private businesses have an anticipatory "reasonable adjustments" duty under the Equality Act 2010 that covers websites but names no technical standard and is enforced only by individual civil claims, so legal pressure is weak. Public bodies must meet WCAG 2.2 AA under the 2018 Regulations, monitored by GDS using axe plus manual checks; there is no UK plan to mirror the EAA.

### Cited Findings
- Equality Act 2010: service providers must not discriminate (s.29) and must make reasonable adjustments (s.20), a duty owed to disabled people at large (anticipatory). No WCAG level is specified in the Act. **[recalled]** — [Equality Act 2010, legislation.gov.uk](https://www.legislation.gov.uk/ukpga/2010/15/contents)
- The Public Sector Bodies (Websites and Mobile Applications) (No. 2) Accessibility Regulations 2018 require public sector sites and apps to be accessible and to publish an accessibility statement. **[recalled]** — [SI 2018/952, legislation.gov.uk](https://www.legislation.gov.uk/uksi/2018/952/contents)
- GDS monitors a sample of public sector sites on behalf of the Minister for the Cabinet Office; the technical standard is "level AA of the Web Content Accessibility Guidelines (WCAG) version 2.2". Page last updated 30 September 2024. **[fetched]** — [GOV.UK monitoring guidance](https://www.gov.uk/guidance/public-sector-website-and-mobile-application-accessibility-monitoring)
- GDS method: "simplified" tests use the automated tool axe supplemented by manual checks (keyboard-only, zoom, small screen); "detailed" audits cover the full range of WCAG AA criteria and include assistive technology. **[fetched]** — [GOV.UK monitoring guidance](https://www.gov.uk/guidance/public-sector-website-and-mobile-application-accessibility-monitoring)
- After a report, the body must acknowledge within 7 days and fix within 12 weeks; GDS then retests. Reports go to the EHRC (Great Britain) and ECNI (Northern Ireland) for enforcement. Statements must list unresolved issues and third-party content problems. **[fetched]** — [GOV.UK monitoring guidance](https://www.gov.uk/guidance/public-sector-website-and-mobile-application-accessibility-monitoring)
- Law-firm commentary: "there is no equivalent UK accessibility law, and none is proposed"; the government "has not provided any indication" that EAA-equivalent legislation will be introduced. **[search]** — [Taylor Wessing](https://www.taylorwessing.com/fr/interface/2025/predictions-2026/2026-bridging-the-accessibility-gap-through-new-laws-and-old); [Travers Smith](https://www.traverssmith.com/knowledge/knowledge-container/a-new-milestone-for-accessibility-the-european-accessibility-act-applies-tomorrow/)
- A UK Parliament petition asked for a UK version of the EAA, arguing private-sector digital accessibility is poorly enforced under the Equality Act. **[search]** — [petition.parliament.uk/petitions/718415](https://petition.parliament.uk/petitions/718415)

### Inferences
- The UK regulator itself runs axe and then adds manual checks. That is a strong, citable precedent for Probe's positioning: automated first, explicitly incomplete.
- UK demand for a paid audit tool from private merchants is driven by EU exposure, US exposure and commercial motives far more than by domestic enforcement risk.

### Gaps
- Exact date GDS began testing the WCAG 2.2-only criteria (widely reported as October 2024) was removed from the GOV.UK page and not verified.
- Latest GDS/Cabinet Office monitoring report figures (share of sites with issues) not retrieved.
- Number and outcomes of Equality Act website cases: I found none; most claims settle unreported. Whether a non-conformant site breaches the Act is fact-specific and largely untested in reported judgments.
- One vendor blog claimed the UK government has indicated private-sector obligations will be strengthened; no official source found, so treat as unverified.

## 3. United States

### Takeaway
US private litigation is the largest single commercial driver: about 3,100 federal website suits in 2025 (Seyfarth), about 5,100 including New York and California state courts (UsableNet), 70% against ecommerce, 64% against companies under USD 25m revenue, and roughly a quarter to 28% against sites already running an accessibility widget. The DOJ Title II rule (WCAG 2.1 AA for state and local government) was delayed by one year in April 2026, to 26 April 2027 and 26 April 2028.

### Cited Findings
Lawsuit counts (three trackers, three scopes; do not mix)
- Seyfarth Shaw, federal ADA Title III website suits by year: 2017 814; 2018 2,258; 2019 2,256; 2020 2,523; 2021 2,895; 2022 3,255; 2023 2,794; 2024 2,452; 2025 3,117 (+27%). 2025 by state: New York 1,021; Florida 961 (470 in 2024); Illinois 585; Minnesota 162; Pennsylvania 137; California 4 (activity moved to state court). Federal only; counts from keyword searches of Courthouse News data; demand letters and state suits excluded. **[fetched]** — [Seyfarth ADA Title III blog, Mar 2026](https://www.adatitleiii.com/2026/03/federal-court-website-accessibility-lawsuit-filings-bounce-back-in-2025/)
- Website suits were 36% of all 8,667 federal Title III filings in 2025, against 28% in 2024. **[search]** — [Seyfarth ADA Title III blog, Mar 2026](https://www.adatitleiii.com/2026/03/federal-court-website-accessibility-lawsuit-filings-bounce-back-in-2025/)
- UsableNet 2025 year-end (federal plus NY and CA state courts; web, app and video; data 1 Jan–15 Dec 2025): 5,114 lawsuits, 3,195 federal (62%) and 1,919 state (38%). Industry: ecommerce 70%, food service 21%, healthcare 2%, fitness 2%. 64% of cases against companies under USD 25m revenue. 1,427 suits against previously sued companies (45% of federal filings). 36% of the top 500 ecommerce retailers received at least one suit in 2025. **[fetched]** — [UsableNet 2025 year-end report (plain text)](https://info.usablenet.com/2025-year-end-digital-accessibility-lawsuit-report-plain-text)
- Widgets/overlays: summing UsableNet's 2025 monthly figures gives 1,416 lawsuits against companies using accessibility widgets, about 27.7% of 5,114 (my arithmetic from the page's monthly data; the page does not print the total). Secondary coverage says "more than 1,400". **[fetched]** — [UsableNet 2025 year-end report (plain text)](https://info.usablenet.com/2025-year-end-digital-accessibility-lawsuit-report-plain-text)
- UsableNet earlier years: 2024 total 4,187; 2023 reported as 4,630 by one summary (I recall 4,605 from UsableNet's own 2023 report; conflict unresolved). **[search]** — [UsableNet blog, ADA web lawsuit trends 2026](https://blog.usablenet.com/ada-web-lawsuit-trends-2026)
- EcomBack 2025 (PACER, CourtLink and state portals): 3,948 ADA website lawsuits in 2025; 77% of defendants had revenue under USD 25m. EcomBack's 2024 report counted 1,014 suits against Shopify-hosted sites, 31.81% of platform-identified filings, the most of any platform. **[search]** — [EcomBack 2025 report press release, 6 Feb 2026](https://business.mammothtimes.com/mammothtimes/article/abnewswire-2026-2-6-ecomback-releases-2025-website-accessibility-lawsuits-report-3948-businesses-face-ada-legal-action); [letstalkshop.com summary](https://www.letstalkshop.com/blog/shopify-ada-accessibility-lawsuits-protect-store)
- 2026 year to date: UsableNet's midyear report (via Equidox) says digital accessibility suits are "on track to surpass 6,000 in 2026" based on filings to mid-June, nearly 20% above 2025. **[fetched, secondary]** — [Equidox on UsableNet 2026 midyear](https://equidox.co/blog/2026-midyear-accessibility-lawsuits-the-doj-delayed-enforcement-so-plaintiffs-took-action/)
- Unverified 2026 figures from secondary blogs: 5,006 federal Title III suits (all types, not only websites) in H1 2026, up 9% from 4,575 in H1 2025, attributed to Seyfarth; a UsableNet projection of about 6,176; 134 of 432 suits in August 2026 against companies already using a widget. **[search]** — [TestParty lawsuit data hub](https://testparty.ai/blog/ada-website-lawsuits-2026)
- Courts are split on whether online-only businesses are "places of public accommodation": New York federal judges are generally plaintiff-friendly; California federal and state appellate courts have held online-only businesses are not covered; the Second Circuit has not decided. **[fetched]** — [Seyfarth ADA Title III blog, Mar 2026](https://www.adatitleiii.com/2026/03/federal-court-website-accessibility-lawsuit-filings-bounce-back-in-2025/)

Title II rule
- DOJ's April 2024 final rule (28 CFR Part 35, subpart H) requires state and local government web content and mobile apps to meet WCAG 2.1 Level AA; original compliance dates were 24 April 2026 (population 50,000+) and 26 April 2027 (smaller entities and special districts). **[recalled]** — [ADA.gov rule fact sheet](https://www.ada.gov/resources/2024-03-08-web-rule/)
- Interim final rule published and effective 20 April 2026 extends those dates to 26 April 2027 (50,000+) and 26 April 2028 (smaller entities and special district governments). Comments closed 22 June 2026. DOJ said "[t]he amendments do not alter any other provisions of the 2024 final rule"; reasons given were staffing, expertise and budget constraints and confusion over provisions. DOJ also said it is considering a separate rulemaking that could revise scope or requirements for K-12 schools. **[search; Federal Register page blocked automated fetch]** — [Federal Register 2026-07663](https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web); [University of Arizona summary](https://accessibility.arizona.edu/news/doj-issues-interim-final-rule-title-ii-digital-accessibility-compliance-dates)
- The National Federation of the Blind called for immediate reversal of the delay. **[search]** — [NFB](https://nfb.org/node/16506)
- There is still no DOJ regulation setting a technical standard for private businesses under Title III; WCAG 2.1 AA is the de facto benchmark in settlements. **[search]** — [Ogletree on private-sector impact](https://ogletree.com/insights-resources/blog-posts/dojs-extension-of-government-website-accessibility-guidelines-may-impact-private-sector-websites/)

Other US law
- Section 508 (federal agencies and their ICT procurement): the Revised 508 Standards incorporate WCAG 2.0 Level A and AA by reference. **[recalled]** — [Section508.gov](https://www.section508.gov/manage/laws-and-policies/)
- California Unruh Civil Rights Act: statutory damages of no less than USD 4,000 per violation (Cal. Civ. Code s.52), which is why California claims concentrate in state court. **[recalled]** — [Cal. Civ. Code s.52](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=52)
- New York plaintiffs increasingly file in state court because federal courts there have become more demanding on standing. **[fetched]** — [Seyfarth ADA Title III blog, Mar 2026](https://www.adatitleiii.com/2026/03/federal-court-website-accessibility-lawsuit-filings-bounce-back-in-2025/)

### Inferences
- The defendant profile (ecommerce, sub-USD 25m revenue, Shopify the most-sued platform in 2024) is exactly the Shopify merchant segment, so a UK store that sells to US customers has real exposure even without a US entity; whether a US court has personal jurisdiction over a UK-only seller is fact-specific and unsettled.
- The widget numbers support a specific, defensible statement: installing an overlay has not prevented lawsuits. They do not prove overlays cause lawsuits (no denominator of widget-using sites is given).
- The Title II delay reduces 2026 public-sector urgency in the US but leaves the WCAG 2.1 AA standard intact.

### Gaps
- Seyfarth's and EcomBack's 2026 midyear reports were not located in primary form; all 2026 YTD numbers are secondary and unverified.
- UsableNet 2023 total conflict (4,605 vs 4,630) unresolved; EcomBack 2023 and 2024 totals not retrieved.
- Typical settlement cost: no reliable dataset found. Vendor blogs commonly cite USD 5,000–25,000 plus fees; the only concrete item surfaced was a news report of a Florida flower shop paying USD 7,000 ([MoneyWise](https://moneywise.com/news/florida-flower-shop-owner-pays-7k-to-settle-web-accessibility-lawsuit)). Treat ranges as anecdotal.
- EcomBack's 2025 Shopify share and overlay share not found.
- HHS Section 504 web rule (May 2024) status and dates not checked.
- New York state/city human rights law specifics not researched beyond the forum-shift point.

## 4. Other jurisdictions and AAA

### Takeaway
Canada and Australia follow the same pattern as everywhere else: AA is the legal or de facto bar. I found no law anywhere that mandates WCAG Level AAA across a site.

### Cited Findings
- Ontario's AODA Integrated Accessibility Standards Regulation requires public sector bodies and private/non-profit organisations with 50+ employees to make public websites conform to WCAG 2.0 Level AA (with exceptions for live captions and pre-recorded audio description) since 1 January 2021. **[recalled]** — [Ontario: how to make websites accessible](https://www.ontario.ca/page/how-make-websites-accessible)
- The Accessible Canada Act (2019) applies to federally regulated entities; Canada has adopted EN 301 549 as a national standard (CAN/ASC - EN 301 549). **[recalled]** — [Accessibility Standards Canada](https://accessible.canada.ca/en-301-549-accessibility-requirements-ict-products-and-services)
- Australia: the Disability Discrimination Act 1992 applies to websites; the Australian Human Rights Commission publishes advisory guidance pointing to WCAG. **[recalled]** — [AHRC digital access guidance](https://humanrights.gov.au/our-work/disability-rights/publications/guidelines-equal-access-digital-goods-and-services)
- W3C itself says: "It is not recommended that Level AAA conformance be required as a general policy for entire sites because it is not possible to satisfy all Level AAA Success Criteria for some content." **[recalled]** — [W3C, Understanding Conformance (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/conformance)

### Inferences
- AAA checks in Probe are best framed as "enhanced" quality findings, never as legal requirements. EAA, PSBAR, Title II, Section 508 and AODA all stop at AA.

### Gaps
- Canada/Australia details are recalled, not re-verified; AHRC guidance version and WCAG level it now recommends should be checked.
- I did not do an exhaustive search for AAA mandates; "no law requires AAA" is my inference from the laws surveyed, not a sourced universal claim. Some organisations adopt selected AAA criteria by policy.

## 5. WCAG itself

### Takeaway
WCAG 2.2 has 86 success criteria (31 A, 24 AA, 31 AAA; 55 to reach AA). It added nine criteria and removed 4.1.1 Parsing. WCAG 3.0 is still a Working Draft with no contrast algorithm chosen; APCA was removed from the draft in 2023 and must not be used for conformance claims.

### Cited Findings
- WCAG 2.2 became a W3C Recommendation on 5 October 2023. New criteria: 2.4.11 Focus Not Obscured (Minimum) (AA); 2.4.12 Focus Not Obscured (Enhanced) (AAA); 2.4.13 Focus Appearance (AAA); 2.5.7 Dragging Movements (AA); 2.5.8 Target Size (Minimum) (AA); 3.2.6 Consistent Help (A); 3.3.7 Redundant Entry (A); 3.3.8 Accessible Authentication (Minimum) (AA); 3.3.9 Accessible Authentication (Enhanced) (AAA). 4.1.1 Parsing was removed as obsolete. **[recalled]** — [W3C, What's New in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)
- Counts: WCAG 2.1 had 78 criteria (30 A, 20 AA, 28 AAA). Adding 2 A, 4 AA, 3 AAA and removing one A gives WCAG 2.2: 31 A, 24 AA, 31 AAA = 86; A+AA = 55. (Arithmetic mine from the W3C lists.) **[recalled]** — [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- WCAG 2.2 was approved as ISO/IEC 40500:2025 (W3C announced October 2025). **[recalled]** — [W3C WCAG 2 overview](https://www.w3.org/WAI/standards-guidelines/wcag/)
- Exact requirements **[recalled; quote from the normative text before publishing]** — [WCAG 2.2](https://www.w3.org/TR/WCAG22/):
  - 1.4.3 Contrast (Minimum), AA: text and images of text at least 4.5:1; large text (at least 18pt, or 14pt bold) at least 3:1; exceptions for incidental text (inactive components, decoration, invisible) and logotypes.
  - 1.4.6 Contrast (Enhanced), AAA: at least 7:1; large text at least 4.5:1; same exceptions.
  - 1.4.11 Non-text Contrast, AA: at least 3:1 against adjacent colours for (a) visual information needed to identify UI components and their states, except inactive components or where appearance is set by the user agent and not modified by the author, and (b) parts of graphics required to understand the content.
  - 2.5.5 Target Size (Enhanced), AAA: pointer targets at least 44 by 44 CSS pixels; exceptions: equivalent, inline, user agent control, essential.
  - 2.5.8 Target Size (Minimum), AA: at least 24 by 24 CSS pixels; exceptions: spacing (a 24 CSS px diameter circle centred on each undersized target's bounding box does not intersect another target or its circle), equivalent, inline, user agent control, essential.
  - 1.4.10 Reflow, AA: no loss of information or functionality and no two-dimensional scrolling at a width equivalent to 320 CSS pixels (vertically scrolling content) or a height of 256 CSS pixels (horizontally scrolling content), except parts needing two-dimensional layout (e.g. data tables, maps, images).
  - 1.4.4 Resize Text, AA: text (except captions and images of text) can be resized up to 200% without assistive technology and without loss of content or functionality.
  - 1.4.12 Text Spacing, AA: no loss of content or functionality when the user sets line height to at least 1.5 times font size, spacing after paragraphs to at least 2 times font size, letter spacing to at least 0.12 times font size and word spacing to at least 0.16 times font size.
- WCAG 3.0: latest Working Draft published 3 March 2026. **[search]** — [W3C WAI news, 3 Mar 2026](https://www.w3.org/WAI/news/2026-03-03/wcag3)
- Contrast in WCAG 3: the 8 April 2026 Editor's Draft says "The contrast algorithm used in WCAG 3 is yet to be determined." APCA was marked for removal in early 2023 and dropped from the July 2023 working draft. Roselli: "WCAG3 is years away from being done", perhaps 2030 at the earliest. His advice: pick colours that also pass WCAG 2 contrast, and do not promote APCA as the WCAG 3 algorithm or as a reason to drop WCAG 2 checks. **[fetched]** — [Adrian Roselli, WCAG3 Contrast as of April 2026](https://adrianroselli.com/2026/04/wcag3-contrast-as-of-april-2026.html)
- ACT Rules Format 1.1 reportedly became a W3C Recommendation on 5 February 2026. **[search, secondary]** — [TestParty](https://testparty.ai/blog/automated-wcag-testing)

### Inferences
- "Focus appearance" in WCAG 2.2 is AAA (2.4.13), not AA; the AA focus addition is 2.4.11 Focus Not Obscured. Probe's level labels need to reflect that.
- Probe can show APCA values as supplementary information only, never as pass/fail against a standard, and must always compute the WCAG 2 ratio.
- 4.1.1 is gone in 2.2 but remains in WCAG 2.0/2.1 as referenced by Section 508 and the Title II rule; W3C errata treat it as always satisfied for HTML. Probe should not report 4.1.1 failures.

### Gaps
- W3C pages were not re-fetched; criterion wording above is my paraphrase from memory and must be checked against the normative text.
- WCAG 3.0 formal timeline: W3C gives no Recommendation date; "2028–2030" estimates are commentators' guesses.

## 6. Automated coverage evidence

### Takeaway
Two honest numbers coexist and measure different things: about 57% of issue instances in Deque's own audit data were caught by axe (volume-based, vendor data, inflated by high-frequency issues such as contrast and the since-removed 4.1.1), versus roughly a quarter to a third of success criteria being automatable at all, and 13%–40% of deliberately planted barriers found by individual tools in the GDS audit. No source supports a claim that a passing automated scan shows conformance.

### Cited Findings
- Deque (10 March 2021): from 2,000+ audits, 13,000+ pages and nearly 300,000 issues (first-time assessments by Deque's own customers), "57 percent of issues were completely covered by automated testing"; coverage was measured by volume of issues rather than share of success criteria; Deque describes 20–30% as the "widely-accepted belief" it is challenging. Vendor-produced, not independently verified. **[fetched]** — [Deque, automated testing study](https://www.deque.com/blog/automated-testing-study-identifies-57-percent-of-digital-accessibility-issues/)
- In the same Deque data, automated issues were found for 16 of the 50 WCAG 2.1 A/AA success criteria (32% of criteria). **[search]** — [Deque coverage report](https://www.deque.com/automated-accessibility-coverage-report/)
- axe-core's README states that it finds "on average 57% of WCAG issues automatically" and returns "incomplete" results where it cannot be certain and manual review is needed. **[recalled]** — [axe-core on GitHub](https://github.com/dequelabs/axe-core)
- Roselli (2022, updated 2023): the 57.38% figure came from changing the method from "Total number of success criteria auto testable" to "Number of instances of issues found of the autotestable criterion"; with SC 4.1.1 removed from the calculation the figure falls to about 31%; roughly 30% is "generally accepted as automatically testable in WCAG"; "Objectively, issues are not WCAG Success Criteria"; vendors claiming X% should be made to define "issues". A commenter (Steve Green, Test Partners) says tools can test "approximately a quarter" of checkpoints and that "Tool selection needs to balance" detection against false positives. **[fetched]** — [Adrian Roselli, What Does X% of Issues Mean?](https://adrianroselli.com/2022/07/what-does-x-of-issues-mean.html)
- GDS accessibility tool audit: one page with 142 deliberately introduced barriers run through 13 tools. Barriers found (and including "potential" flags needing human review): SortSite 40% (40%); Tenon 34% (34%); AChecker 31% (35%); WAVE 30% (39%); aXe 29% (30%); Siteimprove 29% (36%); ASLint 28% (35%); FAE 28% (50%); Asqatasun 25% (47%); HTML_CodeSniffer 20% (34%); EIII 17%; Google ADT 17%; Nu Html Checker 13% (16%). "The best performing tool in this category found 40% of the problems we introduced." Page last updated 13 April 2018, so tool versions are old. **[fetched]** — [GDS accessibility tool audit](https://alphagov.github.io/accessibility-tool-audit/)
- GDS's accompanying blog (Feb 2017) reported that a large share of barriers were missed by every tool tested (I recall 29% found by none, i.e. all tools combined reached about 71%). **[recalled, exact figures unverified]** — [GDS accessibility blog, 24 Feb 2017](https://accessibility.blog.gov.uk/2017/02/24/what-we-found-when-we-tested-tools-on-the-worlds-least-accessible-webpage/)
- WebAIM, in the Million report: "All automated tools, including WAVE, have limitations—not all conformance failures can be automatically detected" and "Absence of detected errors does not indicate that a page is accessible or conformant." **[fetched]** — [WebAIM Million 2026](https://webaim.org/projects/million/)
- axe-core rule mapping per a secondary source: 71 rules map to WCAG 2.0 A/AA, 2 to WCAG 2.1 and 1 to WCAG 2.2 (target size), against 55 A/AA criteria. **[search, secondary vendor]** — [TestParty](https://testparty.ai/blog/automated-wcag-testing)
- Academic: Vigo, Brown and Conway, "Benchmarking Web Accessibility Evaluation Tools: Measuring the Harm of Sole Reliance on Automated Tests" (W4A 2013) compared six tools against expert evaluation and found tools covered at most about half of success criteria and caught well under half of actual violations, with material false-positive rates. **[recalled; exact percentages not verified]** — [ACM DL, doi 10.1145/2461121.2461124](https://dl.acm.org/doi/10.1145/2461121.2461124)
- The Overlay Fact Sheet, signed by hundreds of accessibility practitioners, states that automated overlays cannot make a site conformant and that automated repair and detection are inherently partial. **[recalled]** — [overlayfactsheet.com](https://overlayfactsheet.com/)
- W3C ACT Rules: a W3C community/Task Force project publishing test rules with documented pass/fail/inapplicable examples and per-tool implementation reports, intended to harmonise how tools interpret WCAG. **[recalled]** — [W3C ACT Rules](https://www.w3.org/WAI/standards-guidelines/act/rules/)

Which WCAG 2.2 criteria can be machine-tested (my classification, an inference from the above and from how axe-core and measurement probes work; not a sourced count)
- Largely automatable when rendered in a real browser (mechanical, measurable): 1.4.3 and 1.4.6 contrast for text on solid backgrounds; 1.4.4 resize (overflow/clipping detection at 200%); 1.4.10 reflow (horizontal scroll at 320 CSS px); 1.4.12 text spacing (clipping after style injection); 2.5.5 and 2.5.8 target size and spacing; 3.1.1 page language present and valid; 2.4.2 title present; 4.1.2 presence of an accessible name and valid role; 1.3.5 autocomplete token validity; 1.4.2/2.2.x presence of autoplay or meta refresh; 2.4.1 presence of a bypass mechanism.
- Partly automatable (can detect presence or some failures, cannot judge quality or meaning): 1.1.1 (alt present vs alt meaningful); 1.3.1 (structure vs semantics); 1.3.2 meaningful sequence; 1.4.1 use of colour; 1.4.5 images of text; 1.4.11 non-text contrast (needs knowing which pixels convey the state); 1.4.13 content on hover or focus; 2.1.1/2.1.2 keyboard (scripted tabbing finds traps and unreachable controls, not all widgets); 2.4.3 focus order; 2.4.4 link purpose; 2.4.6 headings and labels; 2.4.7, 2.4.11–2.4.13 focus visible/obscured/appearance (measurable per element with scripted focus, but state coverage is incomplete); 2.5.3 label in name; 3.3.1/3.3.2 errors and labels; 4.1.3 status messages. Text over images/gradients/video for contrast is "needs review", not pass/fail.
- Not meaningfully automatable (need human judgement or user testing): 1.2.x captions, audio description and transcripts quality; 1.3.3 sensory characteristics; 2.2.x timing adequacy; 2.3.x flashing (partly); 2.4.5 multiple ways; 2.5.1, 2.5.2, 2.5.4, 2.5.7 gestures, cancellation, motion, dragging alternatives; 3.1.2–3.1.6 language of parts, unusual words, reading level; 3.2.x predictability and consistency across pages; 3.2.6 consistent help; 3.3.3–3.3.9 error suggestion, prevention, redundant entry, accessible authentication; most of the AAA cognitive and media criteria.

What experts say a tool must never claim
- Never claim that no detected errors means accessible or conformant (WebAIM wording above). **[fetched]** — [WebAIM Million 2026](https://webaim.org/projects/million/)
- Never claim an automated product makes or keeps a site WCAG compliant without substantiating evidence (FTC order terms). **[fetched]** — [FTC press release, 3 Jan 2025](https://www.ftc.gov/news-events/news/press-releases/2025/01/ftc-order-requires-online-marketer-pay-1-million-deceptive-claims-its-ai-product-could-make-websites)
- Never quote a coverage percentage without defining the denominator (issues vs criteria vs the tool's own rule list). **[fetched]** — [Roselli](https://adrianroselli.com/2022/07/what-does-x-of-issues-mean.html)
- A partial conformance percentage is not compliance: the Caen court on Carrefour's 71% RGAA figure. **[fetched]** — [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/)

### Inferences
- A defensible statement for Probe: "Automated checks can test roughly a third of WCAG A/AA success criteria and typically catch a minority to a little over half of the issues a full audit finds, depending on the page. A clean scan is not evidence of conformance."
- Probe's measurement probes (target size, reflow, text spacing, resize, contrast up to 7:1) sit in the most reliably automatable band, which is also where WebAIM finds the most failures (contrast). That is a real strength, and the honest framing is "measured facts about this page state", not "criteria passed".
- Each result should carry one of three states: failed (measured), needs human review, not tested by automation. Never "passed the criterion" for partly automatable criteria.

### Gaps
- No authoritative published count of fully/partly/not automatable WCAG 2.2 criteria was retrieved; the three lists above are my own classification and should be presented as such.
- TPGi, Level Access and Karl Groves coverage studies were not located this session. (Groves's "what can be tested and how" analysis is often cited for roughly a quarter fully automatable; I could not verify numbers.)
- Vigo et al. and GDS blog percentages are recalled, not verified.
- No independent, recent (2024–2026) benchmark of false-positive rates across axe, WAVE, Lighthouse, IBM Equal Access, or of AI-assisted tools, was found. Deque's "zero false positives" position is a design goal and vendor claim.
- ACT implementation-report coverage per tool not retrieved.

## 7. State of the web

### Takeaway
Detectable failures are near-universal and got worse in 2026: 95.9% of the top million home pages fail automated WCAG checks, 83.9% have low-contrast text, and Shopify home pages average 75.1 errors, 34% worse than average.

### Cited Findings
- WebAIM Million 2026 (scan February 2026, report updated 30 March 2026): 95.9% of home pages had detected WCAG 2 failures (94.8% in 2025); 56,114,377 errors, average 56.1 per page, up 10.1% from 51 in 2025. **[fetched]** — [WebAIM Million 2026](https://webaim.org/projects/million/)
- Six most common failure types, share of home pages (2026): low contrast text 83.9% (79.1% in 2025); missing alternative text 53.1%; missing form input labels 51%; empty links 46.3%; empty buttons 30.6%; missing document language 13.5%. Low contrast averages about 34 instances per home page, up 15%. **[fetched]** — [WebAIM Million 2026](https://webaim.org/projects/million/)
- Ecommerce platforms (2026): Shopify 75.1 errors per page (+33.9% vs average); Magento 75.8 (+35.0%); PrestaShop 143.2 (+155.3%). The "Shopping" category: 95,039 pages averaging 71.0 errors (+26.6%); only Sports was higher (71.4). **[fetched]** — [WebAIM Million 2026](https://webaim.org/projects/million/)
- ARIA: 82.7% of pages use ARIA; pages with ARIA averaged 59.1 errors versus 42 without; ARIA attributes up 27% in a year; 5.7% of pages had an ARIA menu and 22% of those introduced barriers. **[fetched]** — [WebAIM Million 2026](https://webaim.org/projects/million/)
- Secondary coverage notes the same six error types have led the list for seven consecutive years. **[search]** — [Zurb Radar](https://radar.zurb.com/article/webaim-959-of-home-pages-failed-on-contrast-and-labels-the-same-six-errors-for-seven-years)

### Inferences
- WebAIM's numbers are a floor: they count only WAVE-detectable errors on home pages. The true failure rate against full WCAG AA is higher.
- Contrast is both the most common failure and the most mechanically fixable, which fits Probe's "computed fix" proposition (suggest the nearest passing colour).
- Shopify stores being a third worse than average, in the most-sued category, is the core market fact for Probe.

### Gaps
- HTTP Archive Web Almanac accessibility chapter (2025 edition) was not retrieved; no figures included.
- WebAIM 2025 per-type percentages other than contrast (79.1%) and the headline (94.8%, 51 errors) not re-fetched.
- No independent dataset on Shopify product/collection/cart/checkout templates (as opposed to home pages) found.

## 8. Market size and growth

### Takeaway
Analyst estimates put digital accessibility software at roughly USD 0.8–1.0bn in 2025 growing 6–10% a year, but the estimates are low-quality and inconsistent; deal activity (Level Access buying UserWay for about USD 99m, smaller roll-ups in 2026) shows steady consolidation rather than a boom.

### Cited Findings
- Estimates for 2025 base range from about USD 0.79bn to USD 1.0bn; 2030 projections from about USD 880m to USD 1.37bn, a 56% spread; CAGRs 6.3%–11%. Examples: Kings Research USD 880.6m by 2030 (6.49% CAGR 2023–2030); Market Research Future USD 0.84bn in 2025 (6.82%); SNS Insider USD 786.9m in 2025 (8.35%); 360iResearch "website accessibility software" only: USD 231.8m in 2025 to USD 367.8m by 2030 (9.61%). **[search]** — [TestParty comparison of forecasts](https://testparty.ai/blog/digital-accessibility-software-market); [Kings Research](https://www.kingsresearch.com/press-release/digital-accessibility-software-market); [GII/360iResearch](https://www.giiresearch.com/report/ires1677224-website-accessibility-software-market-by-type.html)
- Level Access announced the acquisition of UserWay at the end of December 2023 and completed it in March 2024; reported value about USD 99m. Forrester called it a "first-of-its-kind deal" combining an audit/platform vendor with an overlay/automation vendor. **[search]** — [Level Access news](https://www.levelaccess.com/news/level-access-completes-acquisition-of-userway-signaling-the-next-evolution-of-digital-accessibility/); [Forrester](https://www.forrester.com/blogs/digital-accessibility-vendor-level-access-to-acquire-userway-in-a-first-of-its-kind-deal)
- accessiBe has raised about USD 58.5m in total, with K1 Investment Management as lead investor. **[search]** — [Tracxn](https://tracxn.com/d/companies/accessibe/__4NDDXdZRSEwgeRf4A4YU55JzEv7mVVsk9UyFoKjYVkk)
- 2026 roll-up activity (aggregator sources, thin detail): Vertus Group (Jonas Software) acquired Magnusmode, May 2026; Volaris acquired IVES, July 2026; AccessiWay (team.blue) acquired Subly; Acquia acquired Monsido (date not confirmed). **[search]** — [Dealroom](https://app.dealroom.co/news/feed/vertus-group-acquires-digital-accessibility-platform-magnusmode); [Dealroom, AccessiWay/Subly](https://dealroom.co/news/169819-accessiway-buys-subly-to-add-video-audio-accessibility-under-one-roof/)

### Inferences
- The software market is small in absolute terms (under USD 1bn globally). It is a niche in which a solo developer can earn a living, not a venture-scale market; the spread in estimates says the analysts do not have good data.
- Money and legal trouble have both concentrated in overlays (accessiBe, UserWay). The FTC order and the lawsuit data have made "automated fix" claims toxic, which opens space for an honest measurement tool but also means buyers are sceptical of automation claims generally.
- Services (manual audits, VPATs, remediation) are probably a larger spend than software, but I found no reliable figure.

### Gaps
- No Forrester, Gartner or IDC market size retrieved; all sizing is from low-tier report mills.
- No 2025–2026 funding or M&A news verified for Deque, Evinced, AudioEye or Siteimprove; AudioEye's reported revenue (it is NASDAQ-listed, so filings exist) not retrieved.
- UserWay deal value is from secondary deal trackers.

## 9. Buyers

### Takeaway
Purchases are triggered by obligations and events rather than goodwill: a legal deadline, a demand letter, a procurement questionnaire, or a monitoring report. The clearest paying segments for a page-level scanner are agencies and in-house developers on ecommerce sites exposed to the US or EU.

### Cited Findings
- Public sector: UK bodies get a GDS report and 12 weeks to fix; US state and local governments face WCAG 2.1 AA deadlines of April 2027/2028. **[fetched/search]** — [GOV.UK monitoring](https://www.gov.uk/guidance/public-sector-website-and-mobile-application-accessibility-monitoring); [Federal Register 2026-07663](https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web)
- Ecommerce: 70% of US digital accessibility suits; 64% of defendants under USD 25m revenue; 45% of federal filings hit previously sued companies, so buyers return after a first suit. **[fetched]** — [UsableNet 2025 year-end](https://info.usablenet.com/2025-year-end-digital-accessibility-lawsuit-report-plain-text)
- EU retailers: regulator information requests (ACM), supervisory cases (PTS) and NGO suits are the triggers. **[fetched]** — [Level Access, 19 Jun 2026](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/)
- Procurement: Section 508 requires US federal agencies to buy accessible ICT; vendors document conformance in a VPAT/Accessibility Conformance Report, whose editions map to WCAG, Section 508 and EN 301 549. **[recalled]** — [Section508.gov](https://www.section508.gov/sell/vpat/); [ITI VPAT](https://www.itic.org/policy/accessibility/vpat)

### Inferences
- A VPAT/ACR cannot be honestly produced from automated output alone, because it requires a statement per criterion. Probe output can feed one but must not be marketed as generating one.
- Likely buyer ranking for Probe by fit: (1) Shopify agencies and theme developers (repeat use, need evidence for clients); (2) in-house developers at mid-size merchants selling into the US or EU; (3) merchants reacting to a demand letter (high urgency, low expertise, most likely to misread a clean scan as compliance, hence highest need for careful wording); (4) public sector and higher education (large budgets but procurement-heavy and already served by Siteimprove, Deque, Level Access).
- Individual developers mostly use free tools (axe DevTools, WAVE, Lighthouse); Probe must offer something those do not, i.e. AAA-level measurement and computed fixes.

### Gaps
- No survey data retrieved on who buys accessibility tools or budget sizes. Level Access's annual State of Digital Accessibility report exists ([link](https://www.levelaccess.com/resources/state-of-digital-accessibility-report-2025-2026)) but was not read; it is a vendor survey.
- Higher-education buying behaviour not researched.

## 10. Shopify ecosystem

### Takeaway
Shopify sets a modest automated bar for Theme Store themes (Lighthouse accessibility average of 90, AA-level contrast, 24px targets), the App Store accessibility category is dominated by overlay widgets with weak ratings, and Shopify stores are both measurably worse than average and the most-sued ecommerce platform.

### Cited Findings
- Theme Store requirements: minimum average Lighthouse accessibility score of 90 across the home, product and collection pages (desktop and mobile); body text contrast 4.5:1; text larger than 18pt and non-text elements such as icons and borders 3:1; all parts keyboard accessible including dropdown navigation; visible focus states; focus order matching DOM order; pointer targets at least 24 by 24 CSS pixels (linking to WCAG 2.2 target size minimum for exceptions); alt attributes on all images; labelled form inputs; valid HTML. No WCAG conformance level is claimed overall. **[fetched]** — [Shopify theme store requirements](https://shopify.dev/docs/storefronts/themes/store/requirements)
- App Store listings (snapshots; ratings differ between directories): accessiBe from USD 59/month, rated 4.4 from 21 reviews on its listing; UserWay free plan with paid tiers reported from USD 49 to USD 349/month, rated 2.2 from 9 reviews; Accessibility Way from USD 39/month. **[search]** — [accessiBe listing](https://apps.shopify.com/accesswidget); [UserWay listing](https://apps.shopify.com/userway-accessibility); [Accessibility Way listing](https://apps.shopify.com/accessibilityway)
- Shopify home pages average 75.1 detectable errors, 33.9% above the all-site average (Feb 2026). **[fetched]** — [WebAIM Million 2026](https://webaim.org/projects/million/)
- EcomBack counted 1,014 lawsuits against Shopify-hosted sites in 2024, 31.81% of platform-identified filings. **[search, secondary]** — [letstalkshop.com citing EcomBack](https://www.letstalkshop.com/blog/shopify-ada-accessibility-lawsuits-protect-store)

### Inferences
- A Lighthouse score of 90 is an automated-only threshold, so "Theme Store approved" says little about real conformance; third-party apps, merchant content and customisation then add failures. This is the gap Probe addresses.
- The low review counts on overlay apps (tens, not thousands) suggest either small install bases via the App Store or that merchants install overlays directly by script. Install base cannot be inferred from reviews.
- Shopify's lawsuit share partly reflects its market share among small US merchants; it does not show the platform is less accessible than alternatives (Magento scores about the same in WebAIM).

### Gaps
- Shopify does not publish install counts; no reliable install-base figures found for any accessibility app.
- App Store listings were not opened directly; prices and ratings come from search summaries and may be stale.
- Shopify's hosted checkout accessibility status and any Shopify conformance report (VPAT) not researched.
- 2025 Shopify share of lawsuits not found.

## 11. Legal risk for the tool vendor, and scanning third-party sites

### Takeaway
The accessiBe order makes the rule concrete: do not say an automated product makes or keeps a site WCAG compliant unless you can prove it, and do not disguise marketing as independent review. For scanning, loading a public page in a browser at human-like rates is low risk, but robots.txt, terms of service and the UK Computer Misuse Act mean Probe should identify itself, respect opt-outs, rate-limit and default to sites the user controls.

### Cited Findings
- FTC, 3 January 2025: accessiBe Inc. and accessiBe Ltd. to pay USD 1 million. The FTC alleged claims that accessWidget could make any website WCAG compliant were "false, misleading, or unsubstantiated" because it "did not make all user websites WCAG-compliant", and that third-party articles and reviews were "formatted to look like impartial and objective reviews" without disclosing material connections. Commission vote 5-0 on the proposed order. **[fetched]** — [FTC press release, 3 Jan 2025](https://www.ftc.gov/news-events/news/press-releases/2025/01/ftc-order-requires-online-marketer-pay-1-million-deceptive-claims-its-ai-product-could-make-websites)
- Order terms: prohibits representing that its automated products can make any website WCAG compliant or ensure continued compliance unless it has evidence to support the claim; prohibits misrepresenting material facts and misrepresenting endorsements as independent; requires clear disclosure of unexpected material connections. Each violation of a final order can carry a civil penalty of up to USD 51,744. **[fetched]** — [FTC press release, 3 Jan 2025](https://www.ftc.gov/news-events/news/press-releases/2025/01/ftc-order-requires-online-marketer-pay-1-million-deceptive-claims-its-ai-product-could-make-websites)
- The order was finalised on 21 April 2025 (announced 22 April), Docket C-4817; reported as a 20-year order; accessiBe neither admitted nor denied the allegations. **[search]** — [FTC, final order press release, Apr 2025](https://ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million)
- robots.txt (Robots Exclusion Protocol, RFC 9309, 2022) is a voluntary convention for crawlers; the RFC states the rules "are not a form of access authorization". **[recalled]** — [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html)
- UK: the Computer Misuse Act 1990 s.1 criminalises knowingly unauthorised access to computer material; viewing publicly served pages is not ordinarily unauthorised, but bypassing access controls would be. **[recalled]** — [Computer Misuse Act 1990](https://www.legislation.gov.uk/ukpga/1990/18/contents)
- US: in hiQ Labs v. LinkedIn (9th Cir. 2022) the court held that scraping publicly accessible pages likely does not violate the Computer Fraud and Abuse Act; breach-of-contract (terms of service) claims remained possible. **[recalled]** — [9th Circuit opinion](https://cdn.ca9.uscourts.gov/datastore/opinions/2022/04/18/17-16783.pdf)

Safe and unsafe claims (synthesis from the FTC order, WebAIM wording, Roselli and the Carrefour ruling; my wording)
- Avoid: "compliant", "ADA/EAA/WCAG compliant", "certified", "passes WCAG", "lawsuit-proof", "100%", any overall "accessibility score" presented as conformance, a badge implying approval, unqualified "finds X% of issues".
- Supportable: "We ran N automated checks and M measurements on this page in this state at this viewport on this date; these specific failures were detected; these criteria were not tested and need human review; no automated tool can establish conformance."
- Operate UK consumer-law hygiene as well: the same misleading-claims logic applies under UK unfair commercial practices rules (now in the Digital Markets, Competition and Consumers Act 2024). **[recalled]** — [DMCC Act 2024](https://www.legislation.gov.uk/ukpga/2024/13/contents)

Scanning etiquette (my recommendations, not sourced law)
- Identify with a descriptive User-Agent including a contact/info URL; honour robots.txt disallow rules and any explicit opt-out; one page load at a time per host with a delay; no login, no form submission, no checkout actions, no bypass of bot protection or CAPTCHAs; cache and do not re-scan aggressively; do not publish results about a third party's site without care (a public "this site fails" report invites defamation and demand-letter-farming concerns).

### Inferences
- The FTC theory was ordinary deception law applied to accessibility claims, so it applies in principle to scanners as much as overlays. An "all checks passed" screen with a green tick is the scanner equivalent of accessiBe's compliance claim.
- Probe's liability exposure is mainly (a) a customer relying on a clean report and then being sued, and (b) being used as a tool for serial plaintiffs to trawl sites. Clear scope statements in every report and terms limiting reliance address (a); rate limits and ownership-first defaults reduce (b).
- Whether terms-of-service bans on automated access bind a tool that loads a single page like a browser is legally unsettled and jurisdiction-dependent; a solicitor should review Probe's own terms.

### Gaps
- I did not read the FTC complaint or final Decision and Order text, only the January press release and search summaries of the April one. The 3-0 vote and 20-year term come from secondary sources.
- No case law found on liability of an accessibility scanner vendor for missed issues.
- Scanning-law points are recalled general principles, not verified this session, and are not legal advice; UK position on scraping and website terms should be checked professionally.
- No reported UK ASA or CMA action on accessibility-compliance claims was searched for.
