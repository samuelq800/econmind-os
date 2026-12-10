#!/usr/bin/env bash
# No published ports, IP stack, password, host DB configuration or external service.
set -euo pipefail
world=${1:?provide the frozen World checkout}
driver=${2:?provide the fixture checkout with pg 8.16.3 installed}
[[ $(git -C "$world" rev-parse HEAD) == c809a0e2b5ddb54ac577faada9c19f729e4e6a53 ]]
root=$(mktemp -d /tmp/stage0-bound-private.XXXXXXXX)
mkdir "$root/socket"
name="stage0-bound-fixture-$$"
trap 'rm -rf "$root"' EXIT
cid=$(docker run --pull=never --rm -d --name "$name" --network none --tmpfs /var/lib/postgresql/data --mount "type=bind,src=$root/socket,dst=/var/run/postgresql" -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=fixture_local_owner postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9 -c listen_addresses='')
trap 'docker stop --time 10 "$cid" >/dev/null; rm -rf "$root"' EXIT
for i in {1..100}; do
  if docker exec "$cid" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -q -h /var/run/postgresql -U fixture_local_owner -d postgres'; then break; fi
  sleep 0.2
done
env -i PATH="$PATH" HOME="$root" node scripts/test-season1-observer-stage0.mjs "$world" --bound-pg17 "$name" "$driver"
