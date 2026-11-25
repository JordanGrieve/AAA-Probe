#!/bin/bash
# Applies deploy/vercel/firewall.json to the site's Vercel project (probe-viewer), replacing its
# firewall settings. Run from a folder linked to the project (vercel link --project probe-viewer),
# with the Vercel CLI logged in.
#
#   deploy/vercel/firewall.sh
#
# What it sets: Vercel's bot protection, which shows a browser check to traffic that isn't a
# browser (verified crawlers such as Googlebot and Bingbot pass), and a limit of 300 requests a
# minute from one address, far beyond a person reading the site. The site is static files, so
# this guards bandwidth; the API has its own limits (service: api.RequestLimit, api.RateLimiter).
set -euo pipefail

PROJECT="prj_6ed6h5GZ1Sro18GKrOdz3d7G4Zox"
TEAM="team_ArfrHnGuw4IAgzLinHB8nBca"

vercel api "/v1/security/firewall/config?projectId=$PROJECT&teamId=$TEAM" -X PUT \
  --input "$(dirname "$0")/firewall.json" > /dev/null
echo "Firewall settings applied to probe-viewer."
