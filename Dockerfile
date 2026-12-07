# syntax=docker/dockerfile:1
#
# The hosted scanner's container: one image, two ways to run it (deploy/container/entrypoint.sh):
#   api      the HTTP API, on Cloud Run as a service
#   worker   drains the audit queue and exits, on Cloud Run as a job; with the egress proxy
#
# Build from the repository root (the jar needs probes/ and content/ next to service/):
#   docker build -t probe .
#
# Every base image is pinned by digest, so a rebuild uses exactly the same bytes. To move to a
# newer one: docker pull <image:tag>, then docker inspect --format '{{index .RepoDigests 0}}' <image:tag>.
#
# What is not pinned, on purpose (decided December 2026; ENGINEERING.md §8):
# - apt packages: no versions. apt checks each one against Ubuntu's signed archive index, so what
#   arrives is what Ubuntu published; but the archive keeps only the newest build of each package,
#   so a pinned version stops installing at Ubuntu's next security update and the build breaks.
#   Unpinned, a rebuild takes those updates. A snapshot mirror would pin them, and freeze the
#   security fixes with them until someone moved it by hand.
# - Chromium: its version is fixed by Playwright's (service/pom.xml): Playwright's own installer
#   fetches the one build that Playwright release names, from Playwright's CDN over HTTPS. It
#   checks the download's size, not a hash, and Microsoft publishes none to check it against.

# ---- 1. Build the jar, and unpack Playwright's driver for Linux ----
FROM eclipse-temurin:25-jdk-noble@sha256:4ddc1a8bdaf283421df5487411aff10b797ccf1e06a339041005114c8f489b5c AS build
WORKDIR /src
# The Maven wrapper downloads Maven with curl and unpacks it with unzip; this image has neither.
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip && rm -rf /var/lib/apt/lists/*
# The Maven wrapper and the dependency list first, so Docker can reuse the downloaded
# libraries when only the code changed.
COPY service/mvnw service/pom.xml service/
COPY service/.mvn service/.mvn
RUN --mount=type=cache,target=/root/.m2 cd service && ./mvnw -B -q dependency:go-offline
COPY probes probes
COPY content content
COPY service/src service/src
# The tests ran in CI (and need Docker and a browser), so they are skipped here.
RUN --mount=type=cache,target=/root/.m2 cd service && ./mvnw -B -q package -DskipTests \
 && java -Djarmode=tools -jar target/probe-service-*.jar extract --destination /app \
 && mv /app/probe-service-*.jar /app/app.jar
# Playwright for Java normally unpacks its driver (Node.js and Playwright's own JavaScript, for
# every operating system: 200 MB) into /tmp each time a browser starts; on Cloud Run /tmp is
# memory. Unpack the Linux one once, here; PLAYWRIGHT_DRIVER_DIR below points Playwright at it,
# and the jar with the other systems' copies is left out of the image.
RUN mkdir /tmp/driver && cd /tmp/driver \
 && jar xf /app/lib/driver-bundle-*.jar driver/linux \
 && jar xf /app/lib/driver-1*.jar driver/package \
 && mkdir /opt/playwright-driver \
 && mv driver/linux/node driver/linux/LICENSE driver/package /opt/playwright-driver/ \
 && chmod 755 /opt/playwright-driver/node \
 && rm /app/lib/driver-bundle-*.jar

# ---- 2. Build the egress proxy (Stripe's Smokescreen) from source ----
# v1, the maintained stable line (v2 is untagged and its README warns of breaking changes),
# pinned to a commit. go install checks the code against Go's public checksum database.
FROM golang:1.27-bookworm@sha256:ce59b41415e2524ae99926fe1f37ce48ba8c194dcbd2a56a65436cdcefa2bd34 AS proxy
RUN CGO_ENABLED=0 go install -trimpath -tags=smokescreen_no_prometheus \
    github.com/stripe/smokescreen@e77be504f8f40ed6f169d0b8791bfdf9deed74d3

# ---- 3. What runs ----
FROM eclipse-temurin:25-jre-noble@sha256:f3dd0838e69b881cc382237d5901e74ae3705b1056ad964b2e0e523b174fef99
ENV PLAYWRIGHT_DRIVER_DIR=/opt/playwright-driver \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY --from=build /opt/playwright-driver /opt/playwright-driver
# tini: a tiny first process that passes stop signals on and reaps finished processes.
# Then Chromium's headless shell (the build Playwright uses for headless scans, without the full
# browser's extras), at exactly the version this Playwright expects.
# Its system libraries and fonts are listed by hand: Playwright's own --with-deps also installs
# an X server and its fonts (about 80 MB), which a headless browser never uses. The libraries
# are the ones `ldd chrome-headless-shell` names; the fonts are Playwright's list, so pages in
# Latin, Cyrillic, Greek, Chinese, Japanese, Thai and emoji render as they would for a visitor.
# After a Playwright upgrade, run the local proof (deploy/local): a missing library stops the
# browser starting there.
# libatomic1 is for Playwright's own Node, not Chromium: from Playwright 1.65 the driver's bundled
# node needs libatomic.so.1, which the JRE image doesn't carry, and without it this step stops at
# "error while loading shared libraries" before any browser is installed (seen 7 December 2026).
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini libatomic1 \
    libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 libdbus-1-3 libdrm2 libexpat1 \
    libgbm1 libglib2.0-0t64 libnspr4 libnss3 libudev1 libx11-6 libxcb1 libxcomposite1 libxdamage1 \
    libxext6 libxfixes3 libxkbcommon0 libxrandr2 \
    fontconfig fonts-liberation fonts-noto-color-emoji fonts-ipafont-gothic fonts-wqy-zenhei \
    fonts-tlwg-loma-otf fonts-freefont-ttf \
 && /opt/playwright-driver/node /opt/playwright-driver/package/cli.js install --only-shell chromium \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt /tmp/* \
 && useradd --uid 10001 --user-group --create-home --shell /usr/sbin/nologin probe
COPY --from=proxy /go/bin/smokescreen /usr/local/bin/smokescreen
COPY deploy/container/entrypoint.sh deploy/container/egress-proxy.flags /opt/probe/
COPY --from=build /app /app
RUN chmod 755 /opt/probe/entrypoint.sh

# Not root: Chromium keeps its sandbox on only for a normal user (HANDOFF §9).
USER probe
# Cloud Run sends requests to $PORT (8080 unless it says otherwise).
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "-g", "--", "/opt/probe/entrypoint.sh"]
CMD ["api"]
