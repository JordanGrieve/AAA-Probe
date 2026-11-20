# AWS and headless-browser running costs for Probe (prices as of 15 November 2026)

Conventions used throughout:

- **Date and source of AWS prices:** AWS Price List bulk API files (public JSON/CSV), publication dates 4 to 13 November 2026, fetched 15 November 2026. Region is stated per figure. London = eu-west-2, Ireland = eu-west-1, N. Virginia = us-east-1.
- **Month = 730 hours.** USD is primary. GBP is approximate at **1 USD = 0.756 GBP** and EUR at 1 USD = 0.905 EUR (ECB reference rates for 13 November 2026 via [Frankfurter](https://api.frankfurter.dev/v1/latest?base=USD&symbols=GBP,EUR)). Prices exclude VAT.
- **Baseline scan assumption (mine, not measured):** 1 vCPU, 2 GB, 30 seconds per scan, one browser per job. 1,000 scans = 8.3 compute-hours; 10,000 = 83 hours; 100,000 = 833 hours. One always-on single-concurrency worker can do at most 2 scans a minute = 86,400 a month at 100% utilisation.
- "Not verified this session" means the statement comes from my background knowledge and was not re-checked against a live source. Treat those as leads to confirm.

Price List source files (pattern `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/{Offer}/current/{region}/index.json`): [AmazonECS London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/eu-west-2/index.json), [AmazonECS Ireland](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/eu-west-1/index.json), [AmazonECS N. Virginia](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/us-east-1/index.json), [AWSLambda London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/eu-west-2/index.json), [AmazonRDS London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/eu-west-2/index.json), [AmazonVPC London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonVPC/current/eu-west-2/index.json), [AWSELB London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSELB/current/eu-west-2/index.json), [AmazonEC2 London (CSV, very large)](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/eu-west-2/index.csv), [AmazonCloudWatch London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonCloudWatch/current/eu-west-2/index.json).

---

## 1. ECS Fargate pricing, Spot, task sizes, and Chromium/Playwright on Fargate

### Takeaway
In London an always-on 0.25 vCPU/0.5 GB API task costs about $10.36 a month (x86) and an always-on 1 vCPU/2 GB worker about $41.45 (x86) or $33.16 (ARM); London is about 15% dearer than Ireland and N. Virginia. Fargate Spot in London is currently about 68% cheaper (worker about $13.05 a month x86, $10.44 ARM) with a two-minute interruption warning, and Fargate cannot resize `/dev/shm`, so Chromium needs `--disable-dev-shm-usage`.

### Cited Findings

**On-demand rates (per hour), Price List published 11 Nov 2026**

| Region | x86 vCPU-h | x86 GB-h | ARM vCPU-h | ARM GB-h | Ephemeral storage GB-h (above 20 GB) |
|---|---|---|---|---|---|
| London eu-west-2 | $0.04656 | $0.00511 | $0.03725 | $0.00409 | $0.000129 |
| Ireland eu-west-1 | $0.04048 | $0.004445 | $0.03238 | $0.00356 | $0.000122 |
| N. Virginia us-east-1 | $0.04048 | $0.004445 | $0.03238 | $0.00356 | $0.000111 |

— [AmazonECS London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/eu-west-2/index.json); [Ireland](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/eu-west-1/index.json); [N. Virginia](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/us-east-1/index.json). The N. Virginia figures match the per-second rates on the [Fargate pricing page](https://aws.amazon.com/fargate/pricing/).

**Fargate Spot rates (per hour), AWS Spot price feed read 15 Nov 2026; these float over time**

| Region | x86 vCPU-h | x86 GB-h | ARM vCPU-h | ARM GB-h |
|---|---|---|---|---|
| London | $0.01465873 | $0.00160881 | $0.01172762 | $0.00128768 |
| Ireland | $0.01216384 | $0.00133568 | $0.00972987 | $0.00106974 |
| N. Virginia | $0.01483364 | $0.00162884 | $0.01186545 | $0.00130454 |

— [AWS Fargate Spot price feed](https://dftu77xade0tc.cloudfront.net/fargate-spot-prices.json). The feed lists ARM Spot prices in all three regions, which shows Fargate Spot is offered for ARM there.

- AWS describes Spot as "up to 70%" off, Linux only, with prices that adjust gradually with supply and demand — [Fargate pricing](https://aws.amazon.com/fargate/pricing/).
- Linux tasks are billed per second with a one-minute minimum; 20 GB of ephemeral storage is included and only storage above that is charged — [Fargate pricing](https://aws.amazon.com/fargate/pricing/).
- Spot interruption: a two-minute warning arrives as an EventBridge task state change event and as SIGTERM to the task; `stopTimeout` can be set up to 120 seconds (default 30); Fargate does not replace Spot with on-demand capacity; "A service with only one task is interrupted until capacity is available"; Spot capacity may be unavailable in periods of very high demand — [ECS Fargate capacity providers docs](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-capacity-providers.html).
- `sharedMemorySize` (the `--shm-size` equivalent), `tmpfs`, `devices` and `swappiness` are not supported for Fargate tasks — [ECS API LinuxParameters](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/aws-properties-ecs-taskdefinition-linuxparameters.html).
- Docker's default `/dev/shm` is 64 MB and Chromium uses it heavily; `--disable-dev-shm-usage` makes Chrome write to `/tmp` instead, trading crashes for somewhat slower page loads — [Browserless: Playwright in Docker](https://www.browserless.io/blog/run-playwright-in-docker); [webcrawlerapi glossary](https://webcrawlerapi.com/glossary/playwright/how-to-fix-playwright-random-browser-crashes-in-ci).

**Worked monthly cost of always-on tasks (730 h)**

| Task | London x86 | London ARM | London Spot x86 | London Spot ARM | Ireland / N. Virginia x86 | Ireland / N. Virginia ARM |
|---|---|---|---|---|---|---|
| API 0.25 vCPU / 0.5 GB | (0.25×0.04656 + 0.5×0.00511)×730 = **$10.36** (£7.83) | (0.25×0.03725 + 0.5×0.00409)×730 = **$8.29** | $3.26 | $2.61 | (0.25×0.04048 + 0.5×0.004445)×730 = **$9.01** | **$7.21** |
| Worker 1 vCPU / 2 GB | (0.04656 + 2×0.00511)×730 = **$41.45** (£31.34) | (0.03725 + 2×0.00409)×730 = **$33.16** (£25.07) | (0.01465873 + 2×0.00160881)×730 = **$13.05** | **$10.44** | (0.04048 + 2×0.004445)×730 = **$36.04** | **$28.84** |

### Inferences
- London carries a roughly 15% premium over Ireland for Fargate ($41.45 vs $36.04 for the worker). For a UK solo developer with no data-residency requirement, Ireland is the cheaper sensible default; latency to UK users is a few milliseconds worse.
- ARM saves 20% on Fargate on-demand. The API container (FastAPI) is a zero-risk ARM candidate. The worker can also run on ARM if the Playwright image is built for arm64; building arm64 images on an x86 Windows laptop needs `docker buildx` with emulation or a CI ARM runner.
- Fargate Spot suits the worker well: jobs are 10 to 40 seconds, the queue is in Postgres, and a job that is killed simply needs its lock released and a retry. The two-minute warning is longer than a whole scan. It does not suit a single-task API.
- Sandbox: Fargate does not allow privileged containers or added capabilities such as SYS_ADMIN, so Chromium's namespace sandbox may not start; the common outcome is running with `--no-sandbox` inside the container and relying on Fargate's per-task microVM isolation. Not verified this session on current Fargate platform versions; test before relying on it.
- Minimum Fargate task size is 0.25 vCPU with 0.5, 1 or 2 GB; 1 vCPU allows 2 to 8 GB; ephemeral storage is configurable up to 200 GB. Not verified this session (long-standing documented values).
- Image size and cold start: Fargate has no host image cache, so every new task pulls the whole image. A Playwright+Chromium Python image is typically well over 1 GB, so expect roughly 30 to 90 seconds from RunTask to a ready browser. This is my estimate, not a measured or cited figure. It is the main reason "one Fargate task per scan" gives poor user experience.

### Gaps
- I found no authoritative 2024 to 2026 write-up specifically measuring Playwright on Fargate ARM. Playwright publishes Linux arm64 Chromium builds and multi-arch Docker images to my knowledge, but I did not re-verify that against the Playwright docs in this session.
- No measured Fargate cold-start time for a Playwright image was found; the 30 to 90 second figure is an estimate.

---

## 2. Scale-to-zero options for the worker, and cost per scan

### Takeaway
Per scan (30 s, 2 GB), Lambda costs about $0.0010 (x86) or $0.0008 (ARM) and the first roughly 6,600 scans a month fall inside Lambda's free allowance; Fargate RunTask costs about $0.0014 once start-up time is billed, and an always-on worker only beats both above roughly 40,000 scans a month. App Runner is closed to new customers since 30 April 2026, so it is not an option for a new account.

### Cited Findings
- Lambda London: $0.0000166667 per GB-second x86, $0.0000133334 per GB-second ARM, $0.20 per million requests, ephemeral storage above 512 MB $0.0000000358 per GB-second; free allowance 1,000,000 requests and 400,000 GB-seconds a month. N. Virginia has the same compute rates — [AWSLambda London price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/eu-west-2/index.json); [Lambda pricing](https://aws.amazon.com/lambda/pricing/).
- Initialisation code outside the handler is billed as duration — [Lambda pricing](https://aws.amazon.com/lambda/pricing/).
- Launch flags reported as necessary for Chromium on Lambda: `--no-sandbox`, `--disable-setuid-sandbox`, `--disable-dev-shm-usage`, `--single-process`, `--disable-gpu`; without them the browser process was killed before launch resolved — [AWS Builder Center case study](https://builder.aws.com/content/3GJYEJ9JCw4GpgNfoiI0FPF4U5e/case-study-playwright-survival-on-aws-lambda); similar set in [Crawlee Python Lambda docs](https://crawlee.dev/python/docs/deployment/aws-lambda).
- `--single-process` can break browser contexts on some Chromium builds — [ScrapingBee Lambda guide](https://www.scrapingbee.com/blog/playwright-puppeteer-aws-lambda-web-scraping/).
- Cold start: unpacking Chromium at image build time cut cold start from about 4.1 to 5.0 s to about 2.1 to 2.2 s; raising memory from 1,024 MB to 1,769 MB cut cold start substantially, and 1,769 MB is their suggested starting point — [ScrapingBee Lambda guide](https://www.scrapingbee.com/blog/playwright-puppeteer-aws-lambda-web-scraping/).
- Python packaging: community images exist for Playwright-Python on Lambda, including arm64 — [sjw7444/lambda-playwright-python](https://hub.docker.com/r/sjw7444/lambda-playwright-python); [olga-terekhova/lambda-python-playwright-chromium](https://github.com/olga-terekhova/lambda-python-playwright-chromium).
- App Runner: AWS closed it to new customers from 30 April 2026; existing customers keep access; no new features planned; AWS recommends ECS Express Mode instead — [App Runner availability change](https://docs.aws.amazon.com/ja_jp/apprunner/latest/dg/apprunner-availability-change.html); [InfoQ](https://infoq.com/news/2026/04/aws-deprecates-workmail-apprunne).
- Lightsail containers, London: Nano 0.25 vCPU/0.5 GB $0.0094086/h; Micro 0.25 vCPU/1 GB $0.0134409/h; Small 0.5 vCPU/1 GB $0.0201613/h; Medium 1 vCPU/2 GB $0.0537634/h; Large 2 vCPU/4 GB $0.1075269/h — [AmazonLightsail London price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonLightsail/current/eu-west-2/index.json).
- EC2 on-demand Linux, per hour (price list effective 1 Nov 2026):

| Instance | London | Ireland | N. Virginia |
|---|---|---|---|
| t4g.nano | $0.0047 | n/a (not fetched) | n/a (not fetched) |
| t4g.micro (2 vCPU, 1 GB) | $0.0094 | $0.0092 | $0.0084 |
| t4g.small (2 vCPU, 2 GB) | $0.0188 | $0.0184 | $0.0168 |
| t4g.medium (2 vCPU, 4 GB) | $0.0376 | $0.0368 | $0.0336 |
| t3.small | $0.0236 | $0.0228 | $0.0208 |
| t3.medium | $0.0472 | $0.0456 | $0.0416 |

— [AmazonEC2 London CSV](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/eu-west-2/index.csv); [Ireland](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/eu-west-1/index.csv); [N. Virginia](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/us-east-1/index.csv). EBS gp3 in London is $0.0928 per GB-month (same file).

**Cost per scan, London, 30 s scan at 1 vCPU / 2 GB (arithmetic shown)**

| Option | Arithmetic | Per scan | 1k / 10k / 100k scans compute only |
|---|---|---|---|
| Lambda x86, 2,048 MB | 2 GB × 30 s × $0.0000166667 + $0.0000002 | **$0.00100** | $0 / $3.33 / $93.33 after the 400,000 GB-s free allowance (= 6,666 scans) |
| Lambda ARM, 2,048 MB | 60 GB-s × $0.0000133334 | **$0.00080** | $0 / $2.67 / $74.67 after free allowance |
| Lambda x86, 3,008 MB (more CPU) | 2.9375 GB × 30 s × $0.0000166667 | $0.00147 | n/a |
| Fargate RunTask x86, on-demand, 90 s billed (30 s scan + about 60 s pull/start, my assumption) | $0.05678/h ÷ 3600 × 90 | **$0.00142** (+ $0.000125 for the public IPv4 for 90 s) | $1.54 / $15.4 / $154 |
| Fargate RunTask ARM on-demand, 90 s | $0.04543/h ÷ 3600 × 90 | $0.00114 | $1.14 / $11.4 / $114 |
| Fargate Spot x86, 90 s | $0.01787635/h ÷ 3600 × 90 | $0.00045 | $0.45 / $4.5 / $45 |
| Fargate floor (1-minute minimum) x86 | $0.05678 ÷ 60 | $0.00095 | n/a |
| Always-on Fargate worker x86 ($41.45/mo) | $41.45 ÷ scans | $0.041 / $0.0041 / about $0.00083 (two workers) | $41.45 / $41.45 / $82.90 |
| Always-on Fargate Spot ARM worker ($10.44/mo) | $10.44 ÷ scans | $0.010 / $0.0010 / about $0.0002 | $10.44 / $10.44 / $20.88 |
| One t4g.medium running everything ($33.88/mo incl. disk and IP) | $33.88 ÷ scans | $0.034 / $0.0034 / $0.0006 (after upsizing to t4g.large) | fixed |
| Lightsail Medium container, always on | $0.0537634 × 730 = $39.25/mo | $0.039 / $0.0039 / n/a | fixed |

### Inferences
- **Break-even:** an always-on x86 Fargate worker ($41.45) equals Lambda x86 at about 41,000 scans a month ($41.45 ÷ $0.0010). Below that, Lambda or a stopped-when-idle worker is cheaper; above it, always-on (ideally Spot) wins.
- **What triggers scaling when the queue is in Postgres:** nothing native. Options, in rough order of simplicity: (1) the API, right after inserting the job row, calls Lambda `Invoke` (async) or `ecs:RunTask` / `UpdateService desiredCount=1` directly; the worker then drains the queue and exits or scales in after N idle minutes; (2) the API publishes a custom CloudWatch metric "queue depth" ($0.30 per metric-month plus $0.10 per alarm in London) and a step-scaling policy moves the service 0 to 1, which adds 1 to 3 minutes of alarm latency on top of task start; (3) an EventBridge Scheduler rule runs a tiny Lambda every minute that counts pending rows and adjusts desired count (needs network access to the DB); (4) send a wake-up message to SQS alongside the Postgres row and let SQS-based scaling or a Lambda event source do the waking, keeping Postgres as the source of truth. These are design inferences, not cited.
- **Lambda and the Postgres queue:** a Lambda worker does not poll; it should be invoked per job and then claim the row with `SELECT ... FOR UPDATE SKIP LOCKED`, plus a once-a-minute sweeper invocation for rows whose invocation was lost.
- **Lambda and networking:** a Lambda function that is not attached to a VPC has internet egress with no NAT and no public-IPv4 charge. Attached to a VPC it needs a NAT gateway or NAT instance to reach the internet. That pushes a Lambda worker towards a database reachable over the internet (Neon, Supabase) or towards RDS with a public endpoint and strict TLS and security group rules. Not verified this session.
- **Lambda limits:** container images up to 10 GB, memory up to 10,240 MB and a 15-minute timeout are the long-standing documented limits (stated in the brief; not re-verified). Lambda has no usable `/dev/shm` and only `/tmp` is writable, so `--disable-dev-shm-usage` is mandatory.
- `@sparticuz/chromium` is a Node package that ships a Lambda-tuned Chromium binary; from Python the practical route is a container image (the community images above, or the official Playwright Python image plus the Lambda Runtime Interface Client). Not verified this session.
- **AWS Batch on Fargate** adds no charge beyond Fargate but adds scheduler latency on top of the same cold start, so it is no better than RunTask for a 30-second interactive job. Not verified this session.
- **Lightsail containers** have no scale to zero and the 1 vCPU/2 GB size costs about the same as an on-demand Fargate worker, so they offer nothing here beyond a simpler console.
- **Single EC2 with Spot or Savings Plans:** a 1-year no-upfront Compute Savings Plan typically takes roughly 25 to 35% off t4g on-demand, and t4g Spot is typically 60 to 70% off, but Spot is unsafe for a box that also holds the database. Percentages not verified this session.
- T4g instances are burstable and default to "unlimited" credit mode, where sustained CPU above baseline (20% per vCPU on t4g.medium) is billed at about $0.04 per vCPU-hour. At 100,000 scans × roughly 15 CPU-seconds = about 417 vCPU-hours a month against about 292 earned, the worst-case surplus is about 125 vCPU-hours ≈ $5. Figures not verified this session.

### Gaps
- No public measurement of Playwright-Python cold start on Lambda in 2026 was found; the 2 to 5 second figure is ScrapingBee's Node-based measurement.
- I did not verify current Savings Plan or EC2 Spot percentages for t4g in London.

---

## 3. Postgres: RDS, Aurora Serverless v2, DSQL, free tier, extended support, and alternatives

### Takeaway
The cheapest managed AWS Postgres is RDS db.t4g.micro at about $15.80 a month in London including 20 GB gp3; Aurora Serverless v2 costs $0.14 per ACU-hour in London ($51.10 a month at the 0.5 ACU floor) unless auto-pause to 0 ACU is enabled. New AWS accounts get up to $200 of credits for 6 months instead of 12 months of free RDS, and running an out-of-support Postgres major version triggers Extended Support at $0.118 per vCPU-hour, which is about $172 a month on a 2-vCPU micro instance.

### Cited Findings

**RDS for PostgreSQL, Single-AZ on-demand (price list published 13 Nov 2026)**

| Item | London | Ireland | N. Virginia |
|---|---|---|---|
| db.t4g.micro per hour | $0.018 | $0.017 | $0.016 |
| db.t4g.micro per month (×730) | **$13.14** | $12.41 | $11.68 |
| db.t4g.small per hour | $0.036 | $0.035 | $0.032 |
| db.t4g.small per month | **$26.28** | $25.55 | $23.36 |
| gp3 storage per GB-month | $0.133 | $0.127 | $0.115 |
| Backup storage beyond free allocation, per GB-month | $0.10 | $0.095 | $0.095 |
| Aurora PostgreSQL Serverless v2 per ACU-hour | $0.14 | $0.14 | $0.12 |
| Aurora standard storage per GB-month | $0.10 | $0.11 | $0.10 |
| Aurora I/O per million requests (standard config) | $0.20 | $0.22 | n/a (not extracted) |
| Extended Support, PostgreSQL 13, years 1 to 2, per vCPU-hour | $0.118 | $0.112 | $0.10 |
| Extended Support, year 3, per vCPU-hour | $0.235 | $0.224 | $0.20 |

— [AmazonRDS London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/eu-west-2/index.json); [Ireland](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/eu-west-1/index.json); [N. Virginia](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/us-east-1/index.json).

- Aurora Serverless v2 can be set to a minimum of 0 ACU, which enables automatic pause after a configurable idle interval; there is no instance-capacity charge while paused; a minimum of 0.5 ACU or more disables auto-pause — [Aurora auto-pause docs](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html); [AWS announcement, Nov 2024](https://aws.amazon.com/about-aws/whats-new/2024/11/amazon-aurora-serverless-v2-scaling-zero-capacity).
- Resume from pause is reported at roughly 15 seconds by third-party sources; AWS docs searched did not give a number — [DEV Community](https://dev.to/sudo_anuj/scaling-to-zero-with-amazon-aurora-serverless-v2-553n).
- Aurora DSQL, London: $0.0000095 per DPU ($9.50 per million DPUs) and $0.45 per GB-month; first 100,000 DPUs and 1 GB a month free — [AuroraDSQL London price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AuroraDSQL/current/eu-west-2/index.json). US East is $8 per million DPUs and $0.33 per GB-month — [Aurora DSQL pricing](https://aws.amazon.com/rds/aurora/dsql/pricing/).
- Aurora DSQL uses optimistic concurrency control: transactions run without locks and conflicts are detected at commit — [DSQL concurrency control docs](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/working-with-concurrency-control.html); [AWS Database Blog](https://aws.amazon.com/blogs/database/concurrency-control-in-amazon-aurora-dsql).
- **New-account free plan:** $100 of credits at sign-up plus up to $100 more for exploring services ($200 total); the Free plan lasts up to 6 months and the account closes automatically at 6 months or when credits run out, whichever is first, unless upgraded to the Paid plan; the Free plan cannot scale beyond credits; RDS, Aurora, EC2 and S3 are available on both plans; more than 30 services remain always-free within monthly limits — [AWS Free Tier](https://aws.amazon.com/free/).
- Neon: Free plan $0 with 100 CU-hours per project, 1 GB storage per project (20 GB across projects), scale to zero after 5 minutes (cannot be disabled on Free); Launch $0.106 per CU-hour and $0.35 per GB-month, no monthly minimum; Scale $0.222 per CU-hour — [Neon pricing](https://neon.com/pricing).
- Supabase: Free plan 500 MB database, 2 active projects, paused after 1 week of inactivity; Pro from $25 a month including $10 of compute credits (covers one Micro instance, 1 GB RAM); Small compute $15 a month; Pro egress 250 GB included then $0.09 per GB — [Supabase pricing](https://supabase.com/pricing).

**Worked examples (London)**
- RDS db.t4g.micro + 20 GB gp3: $13.14 + 20 × $0.133 = **$15.80 a month** (£11.94). db.t4g.small + 20 GB: $26.28 + $2.66 = **$28.94**.
- Aurora Serverless v2 at the 0.5 ACU floor, always on: 0.5 × 730 × $0.14 = **$51.10** plus storage and I/O. With auto-pause and, say, 2 active hours a day at 0.5 ACU: 0.5 × 60 × $0.14 = **$4.20** plus storage.
- Extended Support trap: db.t4g.micro has 2 vCPUs, so 2 × $0.118 × 730 = **$172.28 a month** on top of the $13.14 instance, rising to 2 × $0.235 × 730 = $343.10 in year 3.
- Neon Launch at the 0.25 CU minimum, never idle: 0.25 × 730 × $0.106 = **$19.35**; awake 8 hours a day: 0.25 × 240 × $0.106 = **$6.36**; plus $0.35 per GB.

### Inferences
- A job queue polled with `SKIP LOCKED` defeats database auto-pause: any open connection or polling query keeps Aurora Serverless v2 and Neon awake. To benefit from scale-to-zero databases the worker must be push-triggered (see section 2) and connections closed when idle. A resume delay of several seconds (Neon is typically sub-second to a few seconds; Aurora about 15 s) then lands on the first request.
- Aurora DSQL is a poor fit for this design: with optimistic concurrency and no row locks, the `SELECT ... FOR UPDATE SKIP LOCKED` queue pattern is not available in its usual form and would have to become "conditional UPDATE and retry on commit conflict". I could not confirm the exact SKIP LOCKED support status from AWS's compatibility page.
- RDS automated backups are free up to the size of provisioned storage for the instance's region (long-standing rule, consistent with the "exceeding free allocation" wording in the price list), so backups cost about $0 at this scale.
- Under the old scheme (accounts created before 15 July 2025) there were 12 months of 750 free hours of db.t4g.micro and 20 GB; accounts created since then get credits instead. The 15 July 2025 cut-over date is from my background knowledge and is not stated on the page fetched. At roughly $15.80 a month for RDS alone, the $200 of credits is consumed by architecture (a) below in under two months.
- To avoid Extended Support: create the instance on the newest major version (PostgreSQL 17 or 18), keep automatic minor upgrades on, and diarise major-version end-of-standard-support dates. PostgreSQL 13 left RDS standard support in early 2026 and 14 follows roughly a year later; dates not verified this session.
- Postgres in a container on the same EC2 box costs nothing extra but makes backups the developer's job (pg_dump to S3 on a timer, plus EBS snapshots at about $0.05 per GB-month, not verified this session).

### Gaps
- Neon's page did not list regions; I could not confirm a London (aws-eu-west-2) region this session.
- Aurora resume time is from third-party posts only.
- DSQL `SKIP LOCKED` support not confirmed either way from primary docs.

---

## 4. Networking costs and the cheapest sound layout; blocking egress to private, link-local and metadata addresses

### Takeaway
The cheapest sound layout for a Fargate worker that must reach the internet is a public subnet with `assignPublicIp=ENABLED` and a security group with no inbound rules: it costs $3.65 a month per running task for the IPv4 address, versus $40.15 a month plus $0.05 per GB for a single London NAT gateway. Neither security groups nor NACLs can block the task metadata/credentials endpoint at 169.254.170.2, and AWS Network Firewall costs about $288 a month per endpoint, so SSRF protection has to be done in the application or a filtering egress proxy, with a minimal task IAM role as the backstop.

### Cited Findings

| Item | London | Ireland | N. Virginia | Monthly (London, 730 h) |
|---|---|---|---|---|
| NAT gateway, per hour | $0.05 | $0.048 | $0.045 | **$36.50** |
| NAT gateway, per GB processed | $0.05 | $0.048 | $0.045 | usage |
| Public IPv4 address, in use or idle, per hour | $0.005 | $0.005 | $0.005 | **$3.65** each |
| Application Load Balancer, per hour | $0.02646 | $0.0252 | n/a (file shows $0.025 "LoadBalancer-hour"; ALB commonly $0.0225, not confirmed) | **$19.32** |
| ALB LCU-hour | $0.0084 | $0.008 | $0.008 | usage |
| Interface VPC endpoint, per hour (per AZ) | $0.011 | $0.011 | $0.01 | **$8.03** each |
| Interface endpoint data, per GB | $0.01 | $0.01 | $0.01 | usage |
| Data transfer out to internet, first 10 TB, per GB | $0.09 | n/a | n/a | usage, "beyond the global free tier" |
| Network Firewall endpoint, per hour | $0.395 | n/a | n/a | **$288.35** |
| Network Firewall traffic, per GB | $0.065 | n/a | n/a | usage |
| t4g.nano (fck-nat host), per hour | $0.0047 | n/a | n/a | **$3.43** |

— [AmazonVPC London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonVPC/current/eu-west-2/index.json); [AmazonVPC Ireland](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonVPC/current/eu-west-1/index.json); [AmazonVPC N. Virginia](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonVPC/current/us-east-1/index.json); [AWSELB London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSELB/current/eu-west-2/index.json); [AWSELB Ireland](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSELB/current/eu-west-1/index.json); [AmazonEC2 London CSV (NAT, t4g.nano)](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/eu-west-2/index.csv); [AWSNetworkFirewall London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSNetworkFirewall/current/eu-west-2/index.json); [AWSDataTransfer London](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/eu-west-2/index.json).

- Public IPv4 addresses are charged at $0.005 per hour whether in use or idle, billed per second with a 60-second minimum; NAT gateway partial hours are billed as full hours; a "Regional NAT gateway" variant is billed per Availability Zone — [VPC pricing](https://aws.amazon.com/vpc/pricing/).
- fck-nat on a t4g.nano is reported at about $3 to $4 a month with no per-GB NAT fee (normal data-transfer-out still applies), supports up to 5 Gbps burst, and leaves patching and failover to the owner; users report replacing a $32 to $45 NAT gateway with it — [fck-nat GitHub](https://github.com/AndrewGuenther/fck-nat); [DEV Community](https://dev.to/petegleeson/how-i-saved-90-by-switching-nats-36i); [Classmethod](https://dev.classmethod.jp/articles/fck-nat-dev-environment-cost-saving/).
- An AWS expert answer on re:Post states it is not possible to block the Fargate task metadata endpoint, and that the environment variable pointing to it is injected into every container on platform version 1.4.0 and later — [AWS re:Post](https://repost.aws/questions/QUv-4Is8dDQ-2EMQHdGvXV-Q/how-to-restrict-access-to-ecs-fargate-container-metadata-endpoint).
- ECS tasks fetch their IAM role credentials from 169.254.170.2, with a separate credentials path per task — [Sweet Security research](https://www.sweet.security/blog/ecscape-understanding-iam-privilege-boundaries-in-amazon-ecs).

**Worked comparison of worker egress layouts (London, one always-on worker, 10,000 scans a month at an assumed 3 MB per page = 30 GB)**

| Layout | Fixed per month | Variable | Notes |
|---|---|---|---|
| Public subnet, public IP on task, SG with no inbound rules | 1 × $3.65 = **$3.65** | inbound page downloads are free | Cheapest; task has a routable IP but nothing can connect to it |
| Private subnet + NAT gateway (single AZ) | $36.50 + $3.65 (NAT's EIP) = **$40.15** | 30 GB × $0.05 = $1.50; plus every image pull through the NAT | Two AZs doubles the fixed part to $80.30 |
| Private subnet + fck-nat on t4g.nano | $3.43 + $3.65 (EIP) + about $0.74 (8 GB gp3) = **about $7.82** | none for NAT | Single point of failure you maintain; gives one stable egress IP |
| Private subnet + interface endpoints only (ECR api, ECR dkr, Logs, Secrets Manager) | 4 × $8.03 = **$32.12** per AZ | $0.01 per GB | Does not give internet access, so it cannot serve the scanner worker at all |
| Add AWS Network Firewall for egress filtering | + **$288.35** per endpoint (and it sits alongside a NAT gateway) | $0.065 per GB | Out of proportion for this project |

### Inferences
- **Why the public-subnet layout is sound:** security groups are stateful and default-deny inbound. A task with a public IP and zero inbound rules accepts no unsolicited connections; it is exposed only in the sense that it has an address. The worker needs egress on TCP 80 and 443 (and UDP/TCP 53 to the VPC resolver) to 0.0.0.0/0. The real risk for a "fetch any URL" worker is outbound (SSRF), and that risk is identical behind a NAT gateway.
- **A stable egress IP** is the one real benefit of NAT (gateway or fck-nat): site owners can allow-list the scanner. With public-IP tasks the source IP changes with every task.
- **What each control can and cannot do:**
  - Security groups are allow-only; they cannot express "everything except RFC1918". Inside the VPC, reachability of private addresses is instead governed by the *destination's* security group, so the practical control is: no resource in the VPC allows inbound from the worker's security group except Postgres on 5432.
  - Network ACLs can deny, are stateless, and are evaluated per subnet. Put the worker in its own subnet; allow its DB address on 5432; deny 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16; then allow 0.0.0.0/0. Rules are numbered and limited (default quota 20 per direction).
  - Link-local addresses (169.254.169.254 EC2 metadata, 169.254.170.2 ECS task metadata and credentials, 169.254.169.253 DNS) are served on the host side of the task's network interface and never traverse the VPC, so neither security groups nor NACLs see them. This matches the re:Post answer above. On Fargate the EC2 instance metadata service is not reachable from tasks to my knowledge, but 169.254.170.2 is. Not verified this session.
  - Therefore the block must be at application level, and it must cover *every* request Chromium makes, not just the initial URL: redirects, iframes, subresources, fetch/XHR, WebSockets and DNS rebinding (a hostname that resolves to a public IP at validation time and a private one at fetch time).
- **Practical enforcement stack (design inference, cheapest first):**
  1. Validate the submitted URL in the API: http/https only, default ports, resolve DNS, reject private, loopback, link-local, CGNAT (100.64.0.0/10), multicast, IPv6 ULA/link-local and IPv4-mapped IPv6.
  2. Run Chromium with `--proxy-server` pointing at a small filtering forward proxy in the same task (a sidecar such as Stripe's open-source Smokescreen, or Squid with deny ACLs) that resolves the name itself and refuses denied ranges at connect time. This closes redirects, subresources and DNS rebinding in one place. Disable WebRTC and QUIC so nothing bypasses the proxy.
  3. As defence in depth use Playwright `page.route("**/*")` to abort requests to denied hosts, and Chromium `--host-resolver-rules` to map metadata hostnames to an unroutable address.
  4. Give the worker task role almost nothing (for example `s3:PutObject` on one prefix) so that leaked task credentials are near-worthless; keep DB credentials out of the browser process environment; consider running the worker with no task role at all and having it return results through the API.
  5. Set a CloudWatch or CloudTrail alarm on the worker role being used from an unexpected source IP (optional).
- On Lambda the equivalent sensitive local endpoint is the runtime API on loopback (127.0.0.1:9001) and credentials sit in environment variables; block loopback the same way. Not verified this session.
- A managed remote browser (section 7) moves the page-fetching out of the developer's AWS network entirely, which removes this class of SSRF from the developer's infrastructure.

### Gaps
- I did not find an official AWS guide on SSRF hardening for Fargate tasks; the re:Post answer is the closest primary statement.
- The us-east-1 ALB hourly rate did not extract cleanly from the price file (the file shows $0.025 for a generic "LoadBalancer-hour"); the commonly quoted $0.0225 is not confirmed here.
- Whether an API Gateway HTTP API with a VPC link to a Fargate service (via Cloud Map) can replace the ALB at no fixed hourly cost was not verified; it is a known pattern and worth checking because it would remove $19.32 plus two IPv4 charges.

---

## 5. Other line items

### Takeaway
Everything else is small at this scale (typically $1 to $10 a month in total), with three exceptions worth watching: CloudWatch Logs ingestion is $0.5985 per GB in London, custom metrics are $0.30 each, and a WAF web ACL with one rate-limit rule is a $6 a month floor. An ALB is a $19.32 fixed cost that API Gateway HTTP API ($1.16 per million requests) or a Lambda function URL avoids.

### Cited Findings (London, eu-west-2 unless stated)
- ECR private storage $0.10 per GB-month — [AmazonECR price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECR/current/eu-west-2/index.json).
- S3 Standard $0.024 per GB-month (first 50 TB); PUT/COPY/POST/LIST $0.0053 per 1,000; GET $0.0042 per 10,000 — [AmazonS3 price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/eu-west-2/index.json).
- CloudWatch Logs: $0.5985 per GB ingested (Standard class), $0.299 per GB (Infrequent Access class), $0.0315 per GB-month stored; custom metrics $0.30 per metric-month (first 10,000); standard alarms $0.10 per alarm-month; composite alarms $0.50; Application Signals $1.50 per million signals (first 100 million) — [AmazonCloudWatch price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonCloudWatch/current/eu-west-2/index.json).
- X-Ray: $5.00 per million traces recorded ($0.000005 each), $0.50 per million traces retrieved or scanned; free allowance 100,000 traces recorded and 1,000,000 retrieved a month — [AWSXRay price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSXRay/current/eu-west-2/index.json).
- Secrets Manager: $0.40 per secret per month plus $0.05 per 10,000 API calls — [AWSSecretsManager price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSSecretsManager/current/eu-west-2/index.json).
- AWS WAF: $5.00 per web ACL per month, $1.00 per rule per month, $0.60 per million requests — [awswaf price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/awswaf/current/eu-west-2/index.json).
- API Gateway: HTTP API $1.16 per million requests (first 300 million); REST API $3.50 per million — [AmazonApiGateway price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonApiGateway/current/eu-west-2/index.json).
- Route 53 resolver DNS queries $0.40 per million — [AmazonRoute53 price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRoute53/current/eu-west-2/index.json).

**Worked per-volume estimates (my assumptions: 50 KB of logs per scan; 5 screenshot crops of 60 KB each per scan, kept 30 days; 1 trace per scan)**

| Item | 1k scans | 10k scans | 100k scans |
|---|---|---|---|
| CloudWatch Logs ingestion (0.05 / 0.5 / 5 GB × $0.5985) | $0.03 | $0.30 | $2.99 |
| S3 storage (0.3 / 3 / 30 GB × $0.024) | $0.01 | $0.07 | $0.72 |
| S3 PUTs (5k / 50k / 500k × $0.0053 per 1,000) | $0.03 | $0.27 | $2.65 |
| X-Ray traces (within 100k free) | $0 | $0 | $0 |
| ECR (1.5 GB of images) | $0.15 | $0.15 | $0.15 |
| Secrets Manager (2 secrets) | $0.80 | $0.80 | $0.80 |

### Inferences
- **Secrets Manager vs SSM Parameter Store:** standard SecureString parameters in Parameter Store are free to store and are injected into ECS task definitions the same way, saving $0.40 per secret; Secrets Manager earns its fee only if automatic rotation is wanted. Not verified this session.
- **Route 53** hosted zone is $0.50 a month and ACM public certificates for ALB, CloudFront and API Gateway are free; the hosted-zone price did not appear in the regional price file and is from background knowledge. The developer could equally keep DNS on Cloudflare at no cost.
- **CloudWatch Logs retention defaults to "never expire"**; set 14 to 30 days in Terraform on every log group. OpenTelemetry metrics exported to CloudWatch create one billable custom metric per unique dimension combination, so high-cardinality labels (URL, scan id) on metrics can produce hundreds of $0.30 lines; keep those on traces and logs only.
- **Front door choice:** ALB = $19.32 fixed plus 2 public IPv4 ($7.30) in London; API Gateway HTTP API = $0 fixed, $1.16 per million; Lambda function URL = $0. WAF can attach to ALB, CloudFront and API Gateway REST APIs but not HTTP APIs (not verified this session). For a developer already fluent in Cloudflare, proxying the API hostname through Cloudflare's free plan gives TLS, caching and a basic rate-limiting rule at no cost and avoids the $6 WAF floor.
- **Data transfer out** is free for the first 100 GB a month across the account (the price list says charges apply "beyond the global free tier"; the 100 GB figure is from background knowledge). At 1 MB of API responses and images per scan, even 100,000 scans stays at about 100 GB, so egress is roughly $0 to $9.

### Gaps
- CloudFront pricing (including the flat-rate plans AWS introduced in late 2025 that bundle WAF) was not researched this session and may be a cheaper way to get WAF-style rate limiting; worth a follow-up.
- Always-free allowances for CloudWatch (commonly cited as 5 GB of logs, 10 custom metrics and 10 alarms) were not verified against the current free-plan terms.

---

## 6. Total worked monthly estimates

### Takeaway
On AWS the planned Fargate + RDS + ALB stack idles at about $104 a month in London (about $137 with a NAT gateway), whereas a Lambda + Neon design idles at about $1 and a single t4g.medium running everything costs about $36; at 100,000 scans a month the four AWS designs converge on roughly $70 to $200. Outside AWS, a €8.99 Hetzner VPS or a Fly.io setup at roughly $12 to $30 carries the same load for a fraction of the Fargate price.

### Cited Findings
Unit prices used below are the cited figures from sections 1 to 5. Additional non-AWS prices:

- Fly.io (Ashburn/Secaucus prices, 30 days running): shared-cpu-1x 256 MB $2.19, 512 MB $3.69, 1 GB $6.70; shared-cpu-2x 2 GB $13.39; performance-1x 2 GB $33.00; performance-2x 4 GB $66.00; extra RAM $6 per GB-month; billed per second while running; stopped Machines pay only $0.15 per GB-month of root filesystem; volumes $0.15 per GB-month; dedicated IPv4 $2 a month; egress $0.02 per GB in Europe and North America; Managed Postgres from $38 a month (Basic) plus $0.28 per GB-month; prices vary by region (Frankfurt 1 GB shared-1x is $7.73 against $6.70 in Ashburn, about 15% more); 40% discount for yearly Machine reservations; personal-organisation bills under $5 are waived — [Fly.io pricing](https://docs.fly.io/about/pricing).
- Railway: Hobby $5 a month including $5 of usage; Pro $20 including $20; RAM $10 per GB-month ($0.000231 per GB-minute); CPU $20 per vCPU-month ($0.000463 per vCPU-minute); volumes $0.15 per GB-month; egress $0.05 per GB — [Railway pricing docs](https://docs.railway.com/reference/pricing/plans).
- Render: services $7 a month (Starter, 512 MB, 0.5 CPU) and $25 (Standard, 2 GB, 1 CPU); background workers have no free tier; free Postgres has 256 MB RAM and a 30-day limit; workspace plans changed on 23 April 2026 with Hobby at $0 and Pro at $25 — [Render pricing](https://render.com/pricing.md); [Render compute plans update](https://render.com/docs/compute-plans-update.md). Paid Postgres is reported at roughly $6 to $7 for 256 MB and $19 to $20 for 1 GB by third parties, with conflicting figures — [Activepieces](https://www.activepieces.com/blog/render-pricing-2026-free-tier-workers-total-cost.md).
- Hetzner Cloud, EU locations, excl. VAT, IPv4 and 20 TB traffic included: CX23 (2 vCPU, 4 GB, 40 GB) €5.99; CX33 (4 vCPU, 8 GB, 80 GB) €8.99; CX43 (8 vCPU, 16 GB) €16.49; CAX11 (ARM, 2 vCPU, 4 GB) €6.49; CAX21 (ARM, 4 vCPU, 8 GB) €10.99 — [Hetzner cost-optimized](https://www.hetzner.com/cloud/cost-optimized/). CPX22 (2 vCPU, 4 GB, 80 GB) €16.99 to €19.99 depending on location; CPX32 (4 vCPU, 8 GB) €30.49 to €35.99 — [Hetzner regular performance](https://www.hetzner.com/cloud/regular-performance/). The cost-optimized page showed all those plans as currently unavailable to order at the time of fetching.
- Google Cloud Run (Tier 1 regions, from secondary sources; Google's own page would not render for me): request-based billing $0.000024 per vCPU-second and $0.0000025 per GiB-second plus $0.40 per million requests; instance-based billing $0.000018 per vCPU-second and $0.000002 per GiB-second — [nOps](https://www.nops.io/blog/cloud-run-functions-pricing/); [Cloudchipr](https://cloudchipr.com/blog/cloud-run-pricing). One 2026 secondary guide claims request-based is now $0.000018/$0.000002, which conflicts — [tech-insider](https://tech-insider.org/how-to-set-up-google-cloud-run-2026/).
- Cloud SQL for PostgreSQL shared-core in London (aggregator figures): db-f1-micro about $9 a month, db-g1-small about $31 a month ($0.042 per hour); shared-core tiers are Enterprise edition only and outside the SLA — [Bytebase db-f1-micro](https://www.bytebase.com/dbcost/cloudsql/instance/db-f1-micro/); [Spare Cores db-g1-small](https://sparecores.com/database/gcp/db-g1-small).

### Inferences: the worked estimates

**Shared assumptions.** London region; 30 s scans at 1 vCPU/2 GB; x86 unless stated; "misc" = Route 53 zone $0.50 + two secrets $0.80 + ECR $0.15 + a little logging ≈ $2; per-volume logs and S3 as in the section 5 table; page weight 3 MB per scan for NAT data (assumption); at 100,000 scans the always-on designs need an average of two workers (one baseline plus autoscaled peaks; assumption). GBP at 0.756.

**(a) Fargate API + Fargate worker (always on) + RDS db.t4g.micro + ALB, public subnets, no NAT**

| Line | Arithmetic | $/month |
|---|---|---|
| API task 0.25 vCPU/0.5 GB | section 1 | 10.36 |
| Worker task 1 vCPU/2 GB | section 1 | 41.45 |
| RDS db.t4g.micro + 20 GB gp3 | 13.14 + 2.66 | 15.80 |
| ALB hours | 0.02646 × 730 | 19.32 |
| ALB LCUs at trivial traffic | estimate | 0.50 |
| Public IPv4 × 4 (ALB in 2 AZs = 2, API task, worker task) | 4 × 3.65 | 14.60 |
| Misc | | 2.00 |
| **Idle floor** | | **104.03** (£78.65) |

- 1,000 scans: about **$104**. 10,000 scans: about **$105** (+$0.30 logs, +$0.34 S3). 100,000 scans: 104.03 + second worker 41.45 + its IPv4 3.65 + logs 2.99 + S3 3.37 + LCU about 1.00 = about **$156.50** (£118).
- Same design on ARM for both tasks: idle 104.03 − 2.07 − 8.29 = **$93.67**. With the worker on Fargate Spot ARM ($10.44): idle about **$70.95**. In Ireland instead of London the idle floor drops by roughly $8 to $10.
- Cost per scan (total bill ÷ scans): $0.104 at 1k, $0.0105 at 10k, $0.0016 at 100k.

**(b) The same with tasks in private subnets behind one NAT gateway**

- Change from (a): remove 2 task IPv4 (−$7.30), add NAT gateway $36.50 and its Elastic IP $3.65 = **+$32.85**.
- Idle floor: **$136.88** (£103.48). 1,000 scans: $136.88 + 3 GB × $0.05 = **about $137**. 10,000 scans: 105 + 32.85 + 30 GB × $0.05 = **about $139.40**. 100,000 scans: 156.50 − 3.65 + 32.85 + 300 GB × $0.05 = **about $200.70** (£152).
- NAT in two AZs adds another $40.15. Swapping the NAT gateway for fck-nat cuts the +$32.85 to about +$0.50.

**(c) Lambda API (function URL or HTTP API) + Lambda worker (2 GB, outside any VPC) + Neon**

| Volume | Worker Lambda | API Lambda + HTTP API | Neon | Logs + S3 + misc | Total |
|---|---|---|---|---|---|
| Idle | $0 | $0 | $0 (Free plan) | about $1 | **about $1** (£0.76) |
| 1,000 | $0 (60,000 GB-s, inside free 400,000) | $0 | $0 (Free plan: 100 CU-h = 400 h at 0.25 CU) | about $1 | **about $1** |
| 10,000 | (600,000 − 400,000) × $0.0000166667 = $3.33 | about $0.30 | Launch, awake 8 h/day: $6.36 + $0.35 storage = $6.71 | about $1.60 | **about $12** (£9) |
| 100,000 | (6,000,000 − 400,000) × $0.0000166667 = $93.33 | 2M requests: $0.40 + 100,000 GB-s $1.67 + HTTP API $2.32 = $4.39 | always awake: $19.35 + $0.70 = $20.05 | $2.99 + $3.37 + $1 = $7.36 | **about $125** (£95) |

- Variant with a Fargate RunTask worker instead of Lambda: replace the worker column with $1.54 / $15.40 / $154 (on-demand x86 incl. per-task IPv4) or about $0.45 / $4.50 / $45 on Spot, and accept 30 to 90 s of start-up per scan unless the task stays warm and drains the queue.
- Variant with Aurora Serverless v2 instead of Neon: Aurora lives in a VPC, so the Lambda worker must join the VPC and then needs NAT for internet (+$40.15, or about +$7.82 with fck-nat), and the database is $51.10 a month at 0.5 ACU or a few dollars with auto-pause. That turns a $1 idle floor into $45 to $95, so Neon (or Supabase) is the natural partner for a Lambda design.

**(d) One EC2 instance running API, worker, Postgres and Caddy with Docker Compose**

| Line | Arithmetic | $/month |
|---|---|---|
| t4g.medium (2 vCPU, 4 GB), London | 0.0376 × 730 | 27.45 |
| 30 GB gp3 | 30 × 0.0928 | 2.78 |
| Public IPv4 | | 3.65 |
| Route 53, snapshots, S3 for backups | estimate | 2.00 |
| **Idle floor** | | **about $36** (£27) |

- 1,000 and 10,000 scans: **about $36 to $37**. 100,000 scans: move to t4g.large (8 GB; price inferred as 2 × medium = $0.0752/h = $54.90) → 54.90 + 2.78 + 3.65 + S3 3.37 + misc 2 + up to about $5 of CPU surplus credits = **about $70 to $72** (£54).
- In N. Virginia the t4g.medium is $24.53 and in Ireland $26.86. A t4g.small (2 GB, $13.72) is too tight for Chromium plus Postgres plus the API.
- Trade-offs: no ALB, no NAT, no RDS; single point of failure; backups, OS patching and TLS renewal (Caddy does this automatically) are the developer's job. It teaches less ECS but still exercises VPC, IAM, S3, CloudWatch and Terraform.

**(e) Fly.io Machines** (Ashburn prices; expect roughly +15% in a European region; London multiplier not confirmed)

- API shared-cpu-1x 512 MB always on $3.69; self-run Postgres Machine shared-cpu-1x 1 GB $6.70 + 10 GB volume $1.50; worker shared-cpu-2x 2 GB stopped when idle (about $0.30 rootfs). **Idle about $12.20.**
- Worker running cost: $13.39 ÷ 2,592,000 s = $0.00000517 per second → 35 s per scan (5 s start) = $0.00018 per scan. 1,000 scans **about $12.40**; 10,000 **about $14**; 100,000 **about $30** ($18.08 of worker time). On a dedicated performance-1x ($33.00 ÷ 2,592,000 = $0.0000127 per second, $0.00045 per scan) 100,000 scans is about $57.
- With Fly Managed Postgres instead of a self-run Machine add about $30 ($38 Basic). With Neon Free instead, idle falls to about $4, which is under Fly's $5 waiver threshold.

**(f) Google Cloud Run + Cloud SQL** (Tier 1 rates from secondary sources; London is believed to be a dearer Tier 2 region, unconfirmed)

- Worker per scan: instance-based 30 × ($0.000018 + 2 × $0.000002) = $0.00066; request-based 30 × ($0.000024 + 2 × $0.0000025) = $0.00087.
- Idle: API scales to zero; Cloud SQL db-f1-micro about $9 + about $2 storage = **about $11**. 1,000 scans: **about $11 to $12**. 10,000: about $11 + up to $8.70 = **about $15 to $20** (less whatever monthly free allowance applies). 100,000: $66 to $87 of worker time + db-g1-small about $31 + storage = **about $100 to $120**.
- Cloud Run gives outbound internet without a NAT product and scales to zero natively, which the developer already knows from GCP.

**(g) Railway and Render**

- Railway (bills measured usage per minute): always-on API at about 0.1 vCPU/0.3 GB ≈ $5; idle worker process about $2; Postgres about $3 to $4 + volume $0.75 → **idle about $11 to $12** (the $5 Hobby fee is included in that as usage credit). Per scan at 1 vCPU and 1.5 GB actually used for 0.5 minutes: 0.5 × ($0.000463 + 1.5 × $0.000231) = $0.00040. 1,000 scans **about $12**; 10,000 **about $16**; 100,000 **about $52**. Resource-usage figures are my assumptions.
- Render (fixed instances): API Starter $7 + worker Standard (2 GB, 1 CPU) $25 + Postgres about $7 = **about $39** flat up to roughly 40,000 to 80,000 scans, then +$25 per additional worker → about **$64 to $89** at 100,000.

**(h) Hetzner VPS running everything with Docker Compose**

- CX33 (4 vCPU, 8 GB): €8.99 = **about $9.94** (£7.51) flat at every volume up to 100,000 scans (three concurrent scans gives a theoretical ceiling near 259,000 a month). CX23 (2 vCPU, 4 GB) €5.99 = $6.62 suffices up to about 10,000 a month. ARM equivalents CAX11 €6.49 and CAX21 €10.99.
- Add backups (Hetzner charges a percentage of the server price; not verified) and optionally object storage. No UK location; German and Finnish data centres.

**Summary table (USD per month; GBP in brackets for the idle floor)**

| Architecture | Idle floor | 1k scans | 10k scans | 100k scans |
|---|---|---|---|---|
| (a) Fargate ×2 + RDS + ALB, London | $104 (£79) | $104 | $105 | $157 |
| (a′) same, ARM API + Spot ARM worker | $71 (£54) | $71 | $72 | about $95 |
| (b) (a) + NAT gateway | $137 (£103) | $137 | $139 | $201 |
| (c) Lambda + Neon | $1 (£0.76) | $1 | $12 | $125 |
| (d) one t4g.medium, Docker Compose | $36 (£27) | $36 | $37 | $70 to $72 |
| (e) Fly.io, self-run Postgres | $12 (£9) | $12 | $14 | $30 to $57 |
| (f) Cloud Run + Cloud SQL (Tier 1 rates) | $11 (£8) | $12 | $15 to $20 | $100 to $120 |
| (g) Railway / Render | $12 / $39 | $12 / $39 | $16 / $39 | $52 / $64 to $89 |
| (h) Hetzner CX33 | $10 (£7.50) | $10 | $10 | $10 |

**Setting a price per scan.** Marginal infrastructure cost per scan is between about $0.0001 (owned box) and $0.0015 (Fargate RunTask), i.e. 0.01 to 0.12 pence. Fixed cost dominates until tens of thousands of scans: at 1,000 scans a month the fully loaded cost per scan is $0.104 on (a), $0.036 on (d), $0.001 on (c). Any price of a penny or more per scan covers marginal compute on every architecture; the pricing question is really about recovering the fixed floor and the developer's time.

### Gaps
- Cloud Run and Cloud SQL figures come from secondary sources because Google's pricing page would not render; the Tier 2 uplift for London is unconfirmed.
- Fly.io London regional pricing and Render's current paid Postgres tiers were not confirmed from primary pages.
- The t4g.large price is inferred (double t4g.medium), not read from the price list.
- All utilisation assumptions (two workers at 100k, logs per scan, image sizes, page weight) are mine and should be replaced with measurements.

---

## 7. Managed headless-browser services

### Takeaway
Cloudflare Browser Run (the renamed Browser Rendering) is the cheapest managed option at $0.09 per browser-hour after 10 included hours, about $0.0009 per 35-second scan, and exposes a CDP WebSocket endpoint usable from clients outside Workers; Steel ($0.08 to $0.10 per hour), Browserbase ($0.10 to $0.12 per hour plus a $20 to $99 plan) and Browserless ($0.0015 to $0.0020 per 30-second unit) are in the same order of magnitude. All are roughly cost-neutral against Lambda per scan, and their real value for Probe is removing Chromium packaging and moving SSRF risk off the developer's network.

### Cited Findings
- Cloudflare: "Browser Run, formerly known as Browser Rendering"; two modes, Quick Actions (stateless single HTTP requests for screenshots, PDFs, scraping) and Browser Sessions (Puppeteer, Playwright, CDP, Stagehand); CDP offers "WebSocket access from local machines, CI/CD, or external servers" — [Cloudflare Browser Run overview](https://developers.cloudflare.com/browser-rendering/).
- Cloudflare pricing: Workers Free 10 minutes of browser time a day and 3 concurrent browsers; Workers Paid 10 browser-hours a month included, then $0.09 per browser-hour; 10 concurrent browsers included (monthly average of daily peaks), then $2.00 per additional concurrent browser — [Browser Run pricing](https://developers.cloudflare.com/browser-rendering/pricing/).
- Cloudflare CDP endpoint: `wss://api.cloudflare.com/client/v4/accounts/{account_id}/browser-run/devtools/browser` with `Authorization: Bearer <API_TOKEN>` (token needs "Browser Rendering - Edit"); `keep_alive` from 10,000 ms to 1,200,000 ms (20 minutes), default 60,000 ms; documented as working with any CDP client, naming Puppeteer and Playwright — [Browser Run CDP docs](https://developers.cloudflare.com/browser-rendering/cdp/).
- Browserless: Free 1,000 units a month, 2 concurrent, 2-minute sessions; Prototyping $25 a month (annual billing) for 20,000 units, overage $0.0020; Starter $140 for 180,000 units, overage $0.0017; Scale $350 for 500,000 units, overage $0.0015; one unit = up to 30 seconds of browser time per connection, and each reconnect is a new unit — [Browserless pricing](https://www.browserless.io/pricing).
- Browserbase: Free 1 browser-hour, 3 concurrent, 15-minute sessions; Developer $20 a month with 100 hours then $0.12 per hour, 25 concurrent; Startup $99 with 500 hours then $0.10 per hour, 100 concurrent — [Browserbase pricing](https://www.browserbase.com/pricing).
- Steel: $0.10 per browser-hour on Launch, $0.08 on Scale, with $30 of starting credits (about 300 hours) — [Steel pricing docs](https://docs.steel.dev/overview/pricinglimits). An aggregator lists a $250 a month platform fee on Scale — [toolradar](https://toolradar.com/tools/steel/pricing).
- Apify: Free plan with $5 of monthly usage; Starter $19; Scale $199; compute unit (1 GB-hour) $0.20 on Free and Starter, $0.16 on Scale, $0.13 on Business — [Apify pricing](https://apify.com/pricing).
- ScrapingBee: Hobby $19 for 75,000 credits; Freelance $49 for 250,000; Startup $99 for 1,000,000; a JavaScript-rendered request costs 5 credits; a "JavaScript Scenario" feature allows clicks, scrolls and typing before scraping — [ScrapingBee pricing](https://www.scrapingbee.com/pricing/).

**Worked cost for Probe (35 s of browser time per scan assumed; 1k / 10k / 100k scans = 9.7 / 97 / 972 browser-hours)**

| Service | 1k scans | 10k scans | 100k scans | Per scan at volume |
|---|---|---|---|---|
| Cloudflare Browser Run (plus the Workers Paid subscription) | $0 (inside 10 h) | (97 − 10) × $0.09 = $7.85 | (972 − 10) × $0.09 = $86.60 | $0.00088 |
| Steel Launch | $0.97 (inside $30 credit) | $9.72 | $97.20 | $0.00097 |
| Browserbase | Developer $20 | Developer $20 (97 h inside 100) | Startup $99 + 472 × $0.10 = $146 | $0.0015 |
| Browserless (35 s = 2 units; 30 s or less = 1 unit) | Prototyping $25 (2,000 units) | $25 (20,000 units) | Scale $350 (200,000 units) or Starter $140 if scans stay under 30 s | $0.0014 to $0.0035 |
| Apify (2 GB × 35 s = 0.0194 CU) | $3.89 | $38.90 | $311 to $389 | $0.0031 to $0.0039 |
| ScrapingBee (5 credits per request) | Hobby $19 | Hobby $19 (50,000 credits) | Startup $99 (500,000 credits) | $0.0005 to $0.0019 |

### Inferences
- **Fit for an accessibility scanner.** Probe needs full page control: navigate, inject axe-core and custom probes with `page.evaluate`, read results back, take element-clipped screenshots. Remote-browser services that hand over a CDP or Playwright connection (Cloudflare Browser Run, Browserbase, Browserless, Steel) fit. ScrapingBee is a scraping API rather than a remote browser and is a poor fit; Apify would mean repackaging the worker as an Apify Actor at 3 to 4 times the price.
- **Python.** Playwright for Python supports `chromium.connect_over_cdp(ws_url, headers=...)`, so any service that exposes a CDP WebSocket with header auth should be drivable from the existing Python worker. Cloudflare's docs name Playwright as a CDP client but do not show a Python example; I did not test it. Cloudflare's native Playwright integration is a Workers (TypeScript) library, so the Python route is specifically the external CDP endpoint.
- **Architecture effect.** With a remote browser the worker shrinks to a small I/O-bound Python process (0.25 vCPU/0.5 GB, about $8 to $10 a month on Fargate, or a Lambda at 256 MB), there is no Chromium image, and one worker can run many scans concurrently. Combined with Lambda + Neon this gives an idle floor near $1 to $6 a month and about $0.001 per scan.
- **Trade-offs.** Latency of CDP over the internet (many round trips for axe-core results and screenshots); less control over Chromium version and flags, which matters for reproducible audit results; scans originate from the vendor's IP ranges, which some sites block or serve differently; vendor concurrency caps (10 on Cloudflare's paid plan before $2 per extra); pages are processed on third-party infrastructure.
- **Billing granularity matters at 10 to 40 s per scan:** Browserless rounds up to 30-second units (a 31 s scan costs double a 29 s one). Whether Browserbase and Steel bill per second or with a per-session minimum was not confirmed; a one-minute minimum would raise their 100k figures by about 70%.

### Gaps
- Workers Paid subscription price ($5 a month to my knowledge) was not verified this session.
- No confirmation of Python `connect_over_cdp` against Cloudflare Browser Run, of per-session minimum billing at Browserbase or Steel, or of whether these vendors restrict scanning arbitrary third-party sites in their terms.
- ScrapingBee's ability to return arbitrary evaluated JavaScript results was not confirmed.

---

## 8. Chromium/Playwright resource use, concurrency, and browser reuse

### Takeaway
A single headless Chromium driven by Playwright-Python peaked at about 706 MB on a trivial page in one 2025 measurement, which supports budgeting 1 to 2 GB per concurrent scan; sources consistently recommend launching one browser per worker and using a fresh context per job, recycling the browser periodically. I found no rigorous public benchmark of pages per vCPU.

### Cited Findings
- Measured peak memory for the Python driver plus browser, loading example.com and idling 5 seconds: Chromium headed 1,094 MB, headless 706 MB, headless with minimal flags 690 MB; Firefox 874 / 826 / 770 MB; WebKit 590 / 588 MB — [datawookie, June 2025](https://datawookie.dev/blog/2025/06/playwright-browser-footprint/).
- Practitioner guidance: launch the browser once per worker at start-up and reuse it for every request; a new launch costs about a second and hundreds of MB while a new page or context in an existing browser is much cheaper — [DEV Community, Rendershot](https://dev.to/rendershot/headless-chromium-at-scale-four-fixes-for-a-fleet-that-kept-eating-ram-1mdp).
- Contexts are isolated profiles inside one browser process but have no per-context resource limits, so one leaky or heavy page can affect the others; recycle the browser every few hundred pages — [DEV Community, contexts vs instances](https://dev.to/deepak_mishra_35863517037/scaling-headless-browsers-managing-contexts-vs-instances-1d73); [webscraping.ai](https://webscraping.ai/faq/playwright/what-are-the-memory-management-best-practices-when-running-long-playwright-sessions).
- Raising Lambda memory (and with it CPU share) from 1,024 MB to 1,769 MB cut Chromium cold-start time substantially — [ScrapingBee](https://www.scrapingbee.com/blog/playwright-puppeteer-aws-lambda-web-scraping/).

### Inferences
- The brief's 1 to 2 GB per job is consistent with about 700 MB for an empty page plus headroom for heavy real-world pages, axe-core's DOM traversal and screenshot buffers. 2 GB per concurrent scan is the safe planning figure; 1 GB will produce out-of-memory kills on heavy pages.
- CPU: page load and axe-core are bursty and largely single-threaded per renderer, but Chromium uses several processes (browser, GPU/compositor, network, renderer). Plan on one concurrent scan per vCPU; on Fargate, fractional-vCPU tasks (0.25 or 0.5) will stretch a 15-second scan considerably. This is engineering judgement, not a cited benchmark.
- **Reuse vs launch per job for Probe.** One browser per job gives the strongest isolation between untrusted pages and a clean memory baseline, at the price of roughly 1 second and a process spawn per scan. One browser per worker with a fresh `browser.new_context()` per job saves that second and some memory churn, still isolates cookies, storage and cache, and is the usual choice, but a renderer exploit or memory leak carries across jobs. A reasonable middle path: reuse the browser, new context per job, restart the browser every 50 to 100 jobs or when RSS passes a threshold, and always on any crash or timeout.
- On Lambda and Fargate RunTask the "browser per job" model comes for free because the execution environment is effectively per job; on Lambda a warm environment can keep the browser open between invocations to save the launch time, though `--single-process` instability argues for relaunching.
- Capacity planning by Little's Law: required concurrency = arrival rate × scan duration. 100,000 scans a month = 0.039 scans per second on average × 30 s = 1.2 concurrent on average; with a 4 to 5 times daily peak, plan for 5 to 6 concurrent scans, i.e. about 6 vCPU and 12 GB at peak.

### Gaps
- No controlled benchmark of MB per real-world page, CPU-seconds per page or scans per vCPU for Playwright with axe-core was found. The developer should measure peak RSS and CPU-seconds per scan on 50 to 100 representative URLs before fixing task sizes; this is the single most valuable number for the cost model.
- Playwright's own documentation on Docker and CI resource needs was not fetched this session.

---

## 9. Cost controls and guardrails

### Takeaway
New accounts get at most $200 of credits and a Free plan that closes after 6 months or when credits run out; AWS Activate Founders offers $1,000 of credits to self-funded startups but requires a Paid plan account. AWS has no hard spending cap, so the protection is budgets with alerts plus architectural caps on concurrency.

### Cited Findings
- Free plan: $100 on sign-up plus up to $100 for exploring services; lasts up to 6 months; "You aren't charged unless you upgrade"; the account closes automatically at 6 months or when credits are exhausted; cannot scale beyond credits; not eligible for promotional credits. Paid plan: all services, pay-as-you-go beyond credits, eligible for promotional credits, and new Paid plan customers can also receive up to $200 — [AWS Free Tier](https://aws.amazon.com/free/).
- AWS Activate Founders: $1,000 in credits for self-funded startups not associated with an Activate Provider, with select startups able to qualify for up to $5,000 over time; eligibility includes being new to Activate credits and, per an AWS page, having an account on the Paid plan — [AWS Activate Founders](https://aws.amazon.com/de/activate/founders/); [AWS: applying for Activate credits](https://aws.amazon.com/aws-startups/learn/applying-for-aws-activate-credits-a-step-by-step-guide/). Third-party guides add requirements of a company website and founding within the last 10 years — [Cloudvisor](https://cloudvisor.co/aws-activate-program/).
- CloudWatch alarms cost $0.10 per alarm-month in London — [AmazonCloudWatch price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonCloudWatch/current/eu-west-2/index.json).

### Inferences
- **Free plan as a learning sandbox.** On the Free plan the worst case is the account stopping, not a bill, which makes it a safe place to learn; but Activate credits cannot be applied to it, and $200 covers under two months of architecture (a) or about six months of (d). A sensible sequence: build and tear down with Terraform on the Free plan, then upgrade to Paid and apply for Activate Founders before launch.
- **Guardrails to set on day one (standard AWS practice; not re-verified this session):**
  - AWS Budgets: a monthly cost budget (for example $50) with email alerts at 50%, 80% and 100% actual and 100% forecast. Budgets are free; only budget *actions* beyond the first two are charged.
  - AWS Cost Anomaly Detection: free; create one monitor for all services with a low absolute threshold ($5 to $10).
  - A zero-spend or credits-remaining budget while on credits.
  - Billing data lags by several hours to a day, and none of these stop spending; they only notify. Hard limits must come from the architecture.
- **Architectural caps that bound the bill:** Lambda reserved concurrency on the worker function; ECS service auto-scaling maximum task count; RDS storage autoscaling maximum; S3 lifecycle expiry on screenshots; CloudWatch log retention; no NAT gateway; `terraform destroy` for anything experimental (NAT gateways, ALBs, idle Elastic IPs and RDS instances keep billing when nothing is using them).
- **Things that keep charging after you "stop":** a stopped RDS instance still pays for storage and restarts itself after 7 days; unattached Elastic IPs cost $3.65 a month each; ECR images and EBS snapshots persist. Not verified this session.

### Gaps
- Exact current AWS Budgets pricing and the list of services unavailable on the Free plan were not verified.
- Whether a UK sole trader without a registered company qualifies for Activate Founders was not established.

---

## 10. Abuse and cost risk for a public "paste any URL" scanner

### Takeaway
The worst-case bill is concurrency cap × price per second × seconds in a month, so a hard concurrency cap converts an unbounded risk into a known ceiling: a Lambda worker capped at 2 concurrent 2 GB executions cannot exceed about $175 a month, and fixed-capacity designs (one always-on worker, an EC2 or Hetzner box) have zero marginal abuse cost. Rate limits, result caching and a per-audit timeout then keep real spend far below that ceiling.

### Cited Findings
- Lambda London: $0.0000166667 per GB-second (x86) — [AWSLambda price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/eu-west-2/index.json).
- Fargate London: 1 vCPU/2 GB task = $0.05678 per hour on-demand — [AmazonECS price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECS/current/eu-west-2/index.json).
- NAT gateway data processing in London: $0.05 per GB — [AmazonEC2 London CSV](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/eu-west-2/index.csv).
- WAF rate-based rule floor: $5 web ACL + $1 rule + $0.60 per million requests — [awswaf price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/awswaf/current/eu-west-2/index.json).
- Browserless bills a new unit for each 30 seconds and each reconnect — [Browserless pricing](https://www.browserless.io/pricing).

### Inferences
**Worst-case ceilings (worker saturated 24 hours a day for a month, London)**

| Design | Cap | Arithmetic | Ceiling per month |
|---|---|---|---|
| Lambda worker, 2 GB | reserved concurrency 2 | 2 × 2 GB × 2,628,000 s × $0.0000166667 | **$175** |
| Lambda worker, 2 GB | reserved concurrency 5 | 5 × 2 × 2,628,000 × $0.0000166667 | **$438** |
| Fargate service | max 3 tasks | 3 × $41.45 | **$124** |
| Fargate Spot ARM | max 3 tasks | 3 × $10.44 | **$31** |
| One always-on worker / EC2 / Hetzner | fixed | no marginal cost | **$0 extra** (legitimate users are queued out instead) |
| Cloudflare Browser Run | 10 concurrent | 10 × 730 h × $0.09 | **$657** |

- A single saturated worker performs 86,400 thirty-second scans a month, so the ceiling also bounds how much abuse traffic can be served at all.
- **Per-audit timeout** bounds the unit cost: a 60 s hard kill at 2 GB caps a scan at 120 GB-s = $0.0020 on Lambda or $0.00095 on Fargate, whatever the target page does (infinite loops, endless streams, slow-loris servers). Enforce it outside the browser (process kill or Lambda timeout), not only with Playwright timeouts.
- **Rate limits** bound per-actor spend: 5 anonymous scans per IP per hour is at most 3,600 scans per IP per month ≈ $3.60 on Lambda; a global daily budget (for example 2,000 anonymous scans a day ≈ $2 a day) bounds distributed abuse. Put the limiter in front of the API (Cloudflare free rule, or WAF at $6 a month) and again in the API keyed on account or API key, backed by Postgres.
- **Caching by idempotency key:** key = hash(normalised URL, viewport, ruleset version). Return the cached result if younger than N minutes, and coalesce concurrent identical requests onto one job. Repeat scans of popular URLs then cost $0; the only cost is a row and a few S3 objects.
- **Queue depth cap and per-user concurrency cap** (for example at most 1 running and 3 queued per anonymous IP, global queue of 200) stop one actor from starving others and keep the Postgres table small.
- **Bandwidth abuse:** inbound data is free on AWS without a NAT gateway; behind a NAT gateway a scanner pointed at 1 GB files pays $0.05 per GB, another reason to avoid NAT. Abort requests for large or non-document resources (video, archives) with `page.route`, cap total bytes per scan, and block downloads.
- **Storage abuse:** cap screenshots per scan and pixels per crop, and set an S3 lifecycle expiry; 100,000 scans × 300 KB is only 30 GB ($0.72 a month), so this is minor.
- **Non-cost abuse that affects the design:** the scanner can be used as an anonymising proxy or to hit third-party sites repeatedly (a nuisance source of complaints against the developer's IPs), and for SSRF probing (section 4). Mitigations: per-target-host rate limit (for example one scan per registrable domain per 10 seconds), an identifying User-Agent with a contact URL, a robots/opt-out policy, sign-in for anything beyond a small anonymous allowance, and never returning raw response bodies, only audit findings and crops.
- **Managed-browser billing quirks:** with per-30-second units and per-reconnect charges, retries and scans that run to 31 seconds double the cost; cap scan time at just under a unit boundary where possible.

### Gaps
- No published incident data on bills run up by abuse of public URL-scanning tools was found; the ceilings above are arithmetic, not observed.
- The right anonymous allowance is a product decision that depends on conversion data not available here.
