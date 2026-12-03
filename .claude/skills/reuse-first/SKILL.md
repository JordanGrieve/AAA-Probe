---
name: reuse-first
description: Where Probe's existing helpers live (contrast maths, colour conversion, probe JS calls, page loading, fixture cases) and how to search for one before writing a new one. Use before adding any helper, utility, maths function or test fixture code to this repo.
---

# Probe: reuse first

Before writing a helper, find out whether one exists. This repo is small; the search takes a
minute and a duplicate costs more than that the first time the two copies disagree.

## How to search

Search by the domain noun, not by the name you were going to give it:

```
rg -n -i "luminance|ratio|contrast"   service/src probes
rg -n -i "oklch|srgb|linear|hex|0x[0-9a-f]{6}|>> 16" service/src probes
rg -n -i "selector|evaluate|Symbol.for" service/src probes
rg -n "static .*\("                    service/src/main/java   # every static helper
```

Check both sides: the same idea can exist in Java (`service/src/main/java`) and in the probe
JS (`probes/contrast.js`). If what you need exists but is `private` or package-private, widen
it or move it down a layer (see the `project-structure` skill for which way imports may go).
Don't copy it.

## Helpers that exist

### Contrast and colour (Java)

| Need | Use | Where |
|---|---|---|
| WCAG contrast ratio of two luminances (unrounded) | `Contrast.ratio` | `colour/Contrast.java` |
| Relative luminance of an sRGB int | `Contrast.luminance` | same |
| Luminance of translucent ink over a ground | `Contrast.compositeLuminance(Rgba, int)` | same |
| sRGB curve, either direction (0 to 1) | `Srgb.toLinear`, `Srgb.toEncoded` | `colour/Srgb.java` |
| An opaque colour from an int, and back | `Rgba.opaque(int)`, `.rgb()`; `.withAlpha(a)` | `colour/Rgba.java` |
| `#rrggbb` / `#rrggbbaa` text | `Rgba.hex()` | same |
| sRGB ↔ OKLCH | `Oklch.fromRgb(int)`, `oklch.toRgb()` (gamut-mapped) | `colour/Oklch.java` |
| Large-text test, AA / AAA thresholds | `isLargeText`, `requiredAa`, `requiredAaa` (package-private) | `probes/contrast/ContrastMath.java` |
| Met / not met for a level | `ContrastReport.Requirement.of(required, worstRatio)` | `probes/contrast/ContrastReport.java` |
| Closest colour meeting a ratio, same hue | `ColourFix.closestMeeting(ink, alpha, ground, required)` | `fixes/ColourFix.java` |
| One colour, same hue, meeting a ratio on several grounds at once | `ColourFix.closestMeetingAll(ink, List<Goal>)` (`closestMeeting` is this with one goal) | same |
| Group failures for "what to fix first": axe rule groups, group ids, ranking | `FixGroups.ofAxe`, `contrastId`, `ranked` / `RANKING` (package-private) | `audit/FixGroups.java` |
| A rule's plain-language explanation for a finding (`about`) | `RuleContent.about(ruleId)`; Probe's contrast rule is `RuleContent.CONTRAST_RULE` | `audit/RuleContent.java`, `content/rules.json` |
| A report's WCAG 2.2 coverage section | `CoverageMap.of(report, axeRulesRun)` (`AxeAudit.run(page).rulesRun()` gives the map) | `audit/CoverageMap.java`, `content/wcag.json` |
| axe tag → criterion (`wcag1410` → `1.4.10`), level | `AxeAudit.criteria`, `AxeAudit.level` (package-private) | `audit/AxeAudit.java` |

The sRGB curve exists once, in `Srgb`, and `SrgbTest` checks that its two directions agree.
Don't write `0.04045` or `2.4` anywhere else.

### Decisions (`probe-decisions.json`, read by `probe summary` only)

| Need | Use | Where |
|---|---|---|
| A finding's key (`<rule>\|<selector>`) and fingerprint | `FindingKey.key`, `FindingKey.fingerprint` (Java); the website has `findingKey` only, for its detail links | `summary/FindingKey.java`, `web/src/lib/finding-key.ts` |
| Read and check a decisions file | `DecisionsFile.read` / `parse` | `summary/DecisionsFile.java` |
| What decisions do on one page (dismissed, decided, stale, not used, no longer found) | `PageDecisions.of(report, decisions)` | `summary/PageDecisions.java` |
| Counts with decisions applied (`failing`, `dismissed`, `needsHumanOpen`) | `Totals.of(pages, failOn, decisions)` | `summary/Totals.java` |

### Browser and probe calls (Java)

| Need | Use | Where |
|---|---|---|
| Open a URL in Chromium, do work, close everything | `PageLoader.withPage(uri, page -> ...)` | `browser/PageLoader.java` |
| Viewport, colour scheme, wait condition | `PageLoader.VIEWPORT_*`, `COLOR_SCHEME`, `WAITED_FOR` | same |
| Scroll through a page and wait for its animations before measuring | `PageSettler.settle(page)` (`PageAudit` already calls it) | `browser/PageSettler.java`, `settle.js` |
| Read a script that sits next to the `browser` classes | `PageSettler.readScript(name)` (package-private) | `browser/PageSettler.java` |
| Elements' boxes in page coordinates, one call for many selectors | `PageEvidence.boxes(page, selectors)` | `browser/PageEvidence.java`, `boxes.js` |
| Full-page JPEG screenshot (height-capped) plus boxes | `PageEvidence.capture(page, selectors, file)` (`PageAudit` calls it for `--screenshot`) | same |
| Run probe JS where the page's scripts can't reach it (never `page.evaluate`): an isolated world over CDP, one per piece of work, args and results as JSON, a script error as a `PlaywrightException` | `try (ProbeWorld world = ProbeWorld.open(page))`, `world.evaluate(fn)`, `world.evaluate(fn, arg)` | `probes/ProbeWorld.java` |
| The same world inside an iframe (also a frame in a process of its own) | `world.frame(fn, arg)`, where `fn` returns the iframe element | same |
| Install a probe's JS once per world | `ProbeScripts.installer(file, key)`, run with `ProbeWorld.evaluate` | `probes/ProbeScripts.java` |
| Call one method of an installed probe | `ProbeScripts.method(key, name)`, run with `ProbeWorld.evaluate` | same |
| Measure contrast: ink only / full / with overrides | `ContrastProbe.measureInk`, `measure`, `measureWith` | `probes/contrast/ContrastProbe.java` |
| Ground pixels behind glyphs | `GroundSampler.sample` | `probes/contrast/GroundSampler.java` |
| Run something with a hard deadline | `Watchdog` (try-with-resources) | `browser/Watchdog.java` |
| Open a page for a hosted scan: every request checked, a deadline that kills only this browser, stage callbacks | `PageLoader.withPage(uri, limit, gate, progress, work)`; throws `PageLoader.TimeoutException`, `PageLoader.BlockedException`; limits in `PageLoader.Limits` | `browser/PageLoader.java`, `browser/RequestFilter.java` |
| The useful line of a Playwright error | `PageLoader.cause(message)` | same |
| A URL for a log line: its site only, no path, query or user name | `LoggedUrl.of(url)` | `browser/LoggedUrl.java` |

### Hosted scanner (Java)

| Need | Use | Where |
|---|---|---|
| May the scanner load this URL? Its normal form (cache key) | `UrlGuard.check(raw)` (throws `UrlGuard.Rejected` with a `Reason`), `UrlGuard.normalise(uri)`; without DNS: `normalForm(raw)` | `guard/UrlGuard.java` |
| May the browser make this request (subresource, redirect hop, ws:, data:)? Did this connection go somewhere allowed? | `UrlGuard.checkRequest(url)`, `UrlGuard.checkConnection(ip, port)` | same |
| Is this address in a blocked range (IPv4 inside IPv6 unwrapped)? | `UrlGuard.blocked(address)` (package-private) | same |
| The browser gate for a hosted scan, built from a guard | `AuditWorker.gate(guard)` (a `browser.RequestGate`) | `worker/AuditWorker.java` |
| Any read or write of the `audits` table; claim (with the global cap), lease, retry, dead letter, queue length | `AuditJobs` | `jobs/AuditJobs.java` |
| Count a request against a per-client limit shared by all API instances | `RateLimits.take(client, limit, window)` | `jobs/RateLimits.java` |
| The rate limit's key for a request (X-Forwarded-For trust, IPv6 /64) | `ClientAddress.of(request)`, `ClientAddress.key(ip)` | `api/ClientAddress.java` |
| Run queued audits | `AuditWorker.drain()` / `runNext()` | `worker/AuditWorker.java` |
| The contract's failure codes | `FailureCode` | `jobs/FailureCode.java` |
| Would starting one more worker help (no storms, the global cap)? A worker has started | `WorkerLaunches.reserve(startGrace, maxRunning)`, `cancel(id)`, `started()` | `jobs/WorkerLaunches.java` |
| Start the Cloud Run Job (metadata-server token, `jobs.run`) | `CloudRunJobLauncher.launch()` (profile prod; build it by hand in tests) | `api/CloudRunJobLauncher.java` |
| Neon's URL with TLS checked; Flyway's direct URL | `ProdDatabase.pooled(url, sslMode)`, `ProdDatabase.direct(url)` | `jobs/ProdDatabase.java` |
| Launch browsers through the egress proxy and/or with Chromium's sandbox | `new PageLoader(limits, extraArgs, PageLoader.Browsing.of(proxy, sandbox))`; `pageLoader.proxied()` | `browser/PageLoader.java` |

### Probe JS (`probes/shared.js`, `probes/contrast.js`)

Helpers every probe shares live in `probes/shared.js`: `ProbeScripts.installer` runs it in
the same script as each probe (so in Probe's world, never the page's) and passes what it
returns as the probe's one argument, `shared`. A probe takes what it needs:
`((shared) => { 'use strict'; const { selectorFor, htmlOf } = shared; ... })`.

| Need | Use |
|---|---|
| A selector matching exactly one element (nearest unique id, then a child path; through shadow roots as `host >>> path`) | `selectorFor(element)` |
| An element's outerHTML, cut to 300 characters | `htmlOf(element)` |
| Drawn, and not hidden from assistive technology (`aria-hidden`, `hidden`, `inert`, `visibility`) | `isShown(element)` |

A helper a second probe needs moves into `probes/shared.js`, with a case on its self-test
page, `probes/selftest/shared.html` (`SharedHelpersTest`). Never paste it into the probe.

`probes/contrast.js`'s public API (returned object): `measureInk`, `glyphBoxes`,
`scrollToText`, `hideInk`, `showInk`, `overrideInk`, `restoreInk`. Internal helpers worth
reusing inside the file: `resolveColour` (any CSS colour → rgba via canvas), `boxChain`,
`effectiveOpacity`, `textSample`, `textNodesByElement`, `skipReason`, `isVisuallyHidden`,
`isInactiveControl`, `isLoadingSkeleton`. A new probe that needs one of these moves it into
`probes/shared.js` first.

### Tests

| Need | Use | Where |
|---|---|---|
| Read `data-case` / `data-expect-*` cases from a page and match probe selectors to them | `FixtureCases.resolve(page, selectors)`, `Resolution.perCase(...)` | `test/.../probes/contrast/FixtureCases.java` |
| Reject misspelt expectation keys | `Case.expectOnly(Set.of(...))` | same |
| Enum → its JSON name | `FixtureCases.jsonName` | same |
| The JSON mapper tests use | `FixtureCases.JSON` | same |
| Run the whole app with real arguments, get its exit code | `ProbeApplicationTest.runApp(args...)` (with `OutputCaptureExtension` for stdout) | `test/.../ProbeApplicationTest.java` |
| Hand-built reports and findings with known values (with `about` and coverage filled in as the engine would) | `Reports.report`, `grey777`, `ghost`, `overGradient`, `rule`, `withAxe`, `CONTRAST` | `test/.../summary/Reports.java` |
| Check a report's JSON against the contract | `ReportSchemaTest.assertMatchesSchema(json)` (add a case there rather than a second validator) | `test/.../ReportSchemaTest.java` |
| Pages at made-up sites answered inside the test (frames from two sites on one page, no server); every site in its own process when asked; is this frame in a process of its own? | `RoutedPages.withPage(pages, url, work)`, `withPageSitePerProcess(...)`, `ownProcess(frame)` | `test/.../probes/RoutedPages.java` |
| A page that lies to every probe (fakes where probes install, built-ins that lie), for checking Probe's isolation | `pages/tamper.html?attacks=seed`, `patch` or `seed,patch`; `window.tampered` lists what it did | `test/resources/pages/tamper.html`, `audit/PageAuditTamperTest` |
| Fixture pages over HTTP (the scanner refuses file: URLs) | `PageServer.url("/pages/x.html")`; also `/redirect?to=<url>`, `/loop?n=<n>` (with `loopRequests(from)`), `/bytes?n=<n>`, `/download`, `/never` | `test/.../PageServer.java` |
| A private address that records whatever reaches it | `PrivateServer` (`origin()`, `hits()`) | `test/.../PrivateServer.java` |
| The real URL guard, letting only `PageServer` through (the test seam) | `new PageServerGuard()`; in Spring, `@Import(ScannerTestSupport.LetThePageServerThrough.class)` | `test/.../PageServerGuard.java` |
| A page that tries one kind of request (image, iframe, fetch, WebSocket, worker, service worker, each also behind a redirect) to a given address | `pages/escape.html?kind=<kind>&trap=<origin>`; `window.done` resolves when it has tried | `test/resources/pages/escape.html` |
| A real Postgres for a Spring test; let `PageServer` through the URL guard | `ScannerTestSupport.database(registry)` in `@DynamicPropertySource` (public, so tests in sub-packages can use it); `@Import(ScannerTestSupport.LetThePageServerThrough.class)` | `test/.../ScannerTestSupport.java` |
| A proxy that refuses everything as Smokescreen does (407, `X-Smokescreen-Error`), recording request lines | `RefusingProxy` (private; move it out if a second test needs it) | `test/.../BrowserRequestsTest.java` |
| A stand-in for the metadata server and the Cloud Run Admin API | `FakeGoogle` (private) | `test/.../api/CloudRunJobLauncherTest.java` |
| The real image against an attacker site, a trap and a DNS server we control | `deploy/local/prove.sh`; add a check there, and a page in `deploy/local/proof/ProofLab.java` | `deploy/local/` |
| Standard checks for a measured case (worst/best ratio, AA/AAA, cautions, exemption) | `ContrastCaseChecks.check` | `test/.../probes/contrast/ContrastCaseChecks.java` |
| Compare a screenshot pixel with a colour, allowing for JPEG error | `Pixels.near(rgb, expected)` | `test/.../browser/Pixels.java` |

Write a new fixture case as HTML in an existing page under `src/test/resources/pages/`
before writing a new test class. Most behaviour changes need one `data-case` element, not
new Java.

## When nothing fits

Put the new helper in the lowest package that every caller may import, give it one job,
and test it. If it duplicates something only partly, say so in the commit message.
