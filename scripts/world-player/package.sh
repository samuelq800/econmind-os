#!/usr/bin/env bash
# Stage the signed-in iframe and its public geography below the OS origin.
# The standalone atlas with its second set of Vite terrain images lives on World Pages.
set -euo pipefail
dist=$(realpath "${1:?Pass the validated World web dist directory}")
target=${2:?Pass a new output directory}
mkdir "$target"
mkdir "$target/assets"
for entry in season1-immersive specs-markdown-2026-09-27 shared brand official-map-source scene-corrections \
  brand-shell.js country-runtime-entry.js country-home-layout.css country-home-surroundings.js
do
  cp -R "$dist/$entry" "$target/"
done
cp "$dist"/assets/*.js "$dist"/assets/*.css "$target/assets/"
cp "$(dirname "$0")/index.html" "$target/index.html"
test -s "$target/season1-immersive/index.html"
test -s "$target/season1-immersive/countries/data/70.json"
for office in CAPTAIN CENTRAL_BANK FINANCE INDUSTRY SOCIAL TRADE
do
  test -s "$target/specs-markdown-2026-09-27/$office.md"
done
