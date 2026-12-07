# Reporting a security problem

Probe's hosted scanner (behind www.wcagchecker.dev) loads any public web address it is given in a
real browser, so the reports that matter most are ways to make it reach something it shouldn't,
run code outside the browser's sandbox, read another person's scan, or run up its bill.

**Please don't open a public issue for these.** Report privately instead:

- On GitHub: the repository's **Security** tab, then **Report a vulnerability**. Only the
  maintainer sees it.
- Or write to the address on the site's privacy page, https://www.wcagchecker.dev/privacy/.

Say what you did, what happened and what you expected, with the address you scanned or the
request you sent. One person runs this in their own time: expect a first answer within a week.

## What is in scope

- The hosted API and worker (`service/`, `probes/`, `Dockerfile`, `deploy/`): getting past the
  address guard or the egress proxy (private addresses, cloud metadata, redirects, DNS
  rebinding), getting round the rate limits or the bot check, a scanned page changing what the
  report says about another page, anything that reads or changes stored scans.
- The website (`web/`): report text from a scanned page shown as anything but text, a link built
  from report data that leads somewhere it shouldn't.

Please test against your own copy where you can: `deploy/local/prove.sh` runs the production
image locally with a stand-in attacker's site and an internal service to aim at. If you test the
live scanner, keep to its limits (3 scans an hour for each visitor) and to pages you own.

## What isn't a security problem

- A scan that misses an accessibility failure, or reports one wrongly: open an ordinary issue.
- A permalink to a report being readable by anyone who has the link: that is how they are shared,
  and the privacy page says so. Reports are deleted after 30 days.
- The API having no login: it is public on purpose, behind the limits above.

Only the code on `main` and what is deployed from it is supported; there are no older versions.
