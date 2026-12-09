#!/usr/bin/env bash
# Recipe from the frozen World Season 1 receipt verification workflow.
set -euo pipefail

remote=https://github.com/samuelq800/econmind-os-world-simulation.git
source_commit=4831f00cb0006141f19d28a1e8b51dd0dbabbefd
source_dir="${RUNNER_TEMP:?}/season1-frozen-h0-source"
input_dir="$RUNNER_TEMP/h0-input"

git clone --no-checkout "$remote" "$source_dir"
git -C "$source_dir" checkout --detach "$source_commit"
test "$(git -C "$source_dir" rev-parse HEAD)" = "$source_commit"
test "$(git -C "$source_dir" remote get-url origin)" = "$remote"
cd "$source_dir"
pnpm install --frozen-lockfile
pnpm --filter @econmind/core build
pnpm --filter @econmind/world-worker build

mkdir "$input_dir"
node --max-old-space-size=5500 tools/office-connection/postwar-gcu-opening.mjs \
  --world WORLD_POSTWAR_GCU_OPENING_20261029_V1 --seed SEED_POSTWAR_GCU_OPENING_20261029_V1 \
  --value-date 2026-10-29 --out "$input_dir/parent" > "$input_dir/parent.log"
printf '%s  %s\n' ee2f777126e9050ce7139e2d9d9e24d2ec7305de95b8380d3e4c35fc4edb314f \
  "$input_dir/parent/final-seed.json" | sha256sum --check --status
node --max-old-space-size=5500 tools/office-connection/postwar-rehearsal-child-source.mjs \
  --parent "$input_dir/parent/final-seed.json" --out "$input_dir/child" --candidate-only > "$input_dir/child.log"
printf '%s  %s\n' 835f9ec096746e3bc8f8cd1a7235fc7a2af0daee06d4ceeedff1fdff99d0262f \
  "$input_dir/child/candidate-seed.json" | sha256sum --check --status
