#!/usr/bin/env bash
# Finds a Java 25 for the engine and writes java-home=<path> to $GITHUB_OUTPUT.
#
# The user's own Java is left alone: nothing here changes JAVA_HOME or PATH for later steps.
# GitHub's Ubuntu images usually carry Java 25 and name it in JAVA_HOME_25_X64 (or _ARM64).
# If that is missing, Temurin 25 is downloaded into the job's temp folder and its checksum
# checked. The checksum comes from the same Adoptium API as the link, so it catches a broken
# download, not a compromised API.
set -euo pipefail

case "$(uname -m)" in
  x86_64) runner_arch=X64; adoptium_arch=x64 ;;
  aarch64 | arm64) runner_arch=ARM64; adoptium_arch=aarch64 ;;
  *) echo "::error title=Probe::Unsupported runner architecture: $(uname -m)"; exit 1 ;;
esac

preinstalled_var="JAVA_HOME_25_${runner_arch}"
home="${!preinstalled_var:-}"

if [ -n "$home" ] && [ -x "$home/bin/java" ]; then
  echo "Using the runner's Java 25 at $home"
else
  home="$RUNNER_TEMP/probe-jdk-25"
  if [ ! -x "$home/bin/java" ]; then
    echo "No Java 25 on this runner; downloading Temurin 25."
    api="https://api.adoptium.net/v3/assets/latest/25/hotspot?architecture=${adoptium_arch}&image_type=jdk&os=linux&vendor=eclipse"
    meta="$(curl -fsSL --retry 3 "$api")"
    link="$(jq -r '.[0].binary.package.link' <<< "$meta")"
    checksum="$(jq -r '.[0].binary.package.checksum' <<< "$meta")"
    archive="$RUNNER_TEMP/probe-jdk-25.tar.gz"
    curl -fsSL --retry 3 -o "$archive" "$link"
    echo "$checksum  $archive" | sha256sum --check --quiet
    mkdir -p "$home"
    tar -xzf "$archive" -C "$home" --strip-components=1
    rm -f "$archive"
  fi
fi

version="$("$home/bin/java" -XshowSettings:properties -version 2>&1 | sed -n 's/^ *java.specification.version = //p')"
if [ "$version" != "25" ]; then
  echo "::error title=Probe::Expected Java 25 at $home but found Java ${version:-unknown}."
  exit 1
fi
echo "java-home=$home" >> "$GITHUB_OUTPUT"
