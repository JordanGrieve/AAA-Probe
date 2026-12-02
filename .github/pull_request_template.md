## What and why

<!-- What changes, for whom, and why now. Link the issue or the conversation that asked for it. -->

## How it was tested

<!-- The commands you ran and what they printed (counts), e.g. `./check.sh --changed`.
     Which guard or test you broke on purpose, and that it failed before it passed.
     What you did with the running thing: the CLI on a page, or the built site in a browser. -->

## Screenshots (UI changes)

<!-- Desktop (1280 wide) and phone (390 wide), before and after. -->

## Accessibility checks done (UI changes)

<!-- Keyboard sweep, accessibility tree, 320px, 200% zoom, reduced motion, forced colours.
     Screen reader: who ran VoiceOver or NVDA (ENGINEERING.md §6), or "not run". -->

## Risks and what is not done

<!-- What could break, what you could not verify, what needs Jordan's decision, and whether
     anything needs deploying by hand (the scanner: the release-scanner skill). -->

## Definition of done

<!-- The same list as ENGINEERING.md §11 (./check.sh repo keeps them identical). Tick honestly;
     explain any box left unticked above. -->

- [ ] I read ENGINEERING.md and the code this changes, and followed the patterns already there.
- [ ] `./check.sh --changed` passes locally after the final edit (CI must be green too before merging: §3).
- [ ] Each new test or guard was seen failing (the code broken on purpose) before it passed.
- [ ] Every bug fix has a regression test (or there is no bug fix here).
- [ ] I used the change for real (the CLI on a page, or the built site in a browser), not only the tests.
- [ ] UI (or no UI changed): keyboard sweep, accessibility tree, 320px, 200% zoom, reduced motion and forced colours checked; screenshots attached.
- [ ] Nothing claims a page meets WCAG: no "compliant", "passes WCAG", score or badge.
- [ ] No check switched off: no suppressions, skipped or focused tests, or lowered thresholds.
- [ ] No secrets, tokens, database URLs or personal data in the diff, the tests or the logs.
- [ ] Docs and skills updated where behaviour or commands changed.
- [ ] Anything not done or not verified is written in this PR.
