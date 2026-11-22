#!/bin/bash
# Step 5: build the container image on this machine and push it to Artifact Registry.
#
# Built locally, not by Cloud Build, so that the image pushed is the one deploy/local/prove.sh
# just tested here (Docker reuses the proof's build, so nothing is rebuilt; the script checks the
# two are the same image), and no build service account or staging bucket is needed. The cost
# is the upload, about 430 MB compressed, the first time; later pushes send only changed layers.
#
# Run deploy/local/prove.sh first. The image is tagged with the git commit; the deploy scripts
# use its digest (sha256:...), so a tag moved later can never change what runs.
source "$(dirname "$0")/config.sh"

root="$(cd "$(dirname "$0")/../.." && pwd)"
tag=$(git -C "$root" rev-parse --short HEAD)
if [ -n "$(git -C "$root" status --porcelain)" ]; then
  # Uncommitted changes: say so in the tag, so the image can't pass for the commit.
  tag="$tag-dirty-$(date +%Y%m%d%H%M%S)"
fi

docker build --platform=linux/amd64 -t "$IMAGE:$tag" "$root"

# The image the local proof ran (deploy/local/compose.yaml names it probe:local).
# Compare the layers (the files in the image), not the image ids: Docker Compose adds its own
# labels to probe:local, so the ids never match even when the contents are identical.
built=$(docker image inspect --format='{{json .RootFS.Layers}}' "$IMAGE:$tag")
proved=$(docker image inspect --format='{{json .RootFS.Layers}}' probe:local 2> /dev/null || true)
if [ "$built" != "$proved" ]; then
  echo "This image is not the one deploy/local/prove.sh last tested (the code changed since?)." >&2
  read -r -p "Run prove.sh again first (recommended). Push anyway? Type yes: " answer
  [ "$answer" = yes ] || exit 1
fi

docker push "$IMAGE:$tag"

# The digest the registry gave the image: name@sha256:...
digest=$(docker inspect --format='{{range .RepoDigests}}{{println .}}{{end}}' "$IMAGE:$tag" | grep "^$IMAGE@" | head -1)
if [ -z "$digest" ]; then
  echo "Could not read the pushed image's digest" >&2
  exit 1
fi
echo "$digest" > "$LAST_IMAGE_FILE"
echo "Pushed $IMAGE:$tag"
echo "Deploy scripts will use $digest"
