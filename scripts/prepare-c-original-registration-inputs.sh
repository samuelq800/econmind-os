#!/usr/bin/env bash
set -euo pipefail
test -z "${SUPABASE_ACCESS_TOKEN:-}"
d="$RUNNER_TEMP/c-source-pair"
mkdir -p "$d"
curl -fsSL 'https://github.com/samuelq800/econmind-os-world-simulation/releases/download/archive-season1-opening-20261204/EconMind-World-Season1-Opening-20261204.zip' -o "$d/original.zip"
echo "2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72  $d/original.zip" | sha256sum -c
curl -fsSL 'https://raw.githubusercontent.com/samuelq800/econmind-os/613a976133987cb1d956b42430ce8d1a032b9444/scripts/industry-registrar-route-review.mjs' -o "$d/industry-registrar-route-review.mjs"
curl -fsSL 'https://raw.githubusercontent.com/samuelq800/econmind-os/0ae4956fa28202c2c2d97d502ca07ed306c3eaba/scripts/rent-registrar-route-review.mjs' -o "$d/rent-registrar-route-review.mjs"
curl -fsSL 'https://raw.githubusercontent.com/samuelq800/econmind-os-world-simulation/2fb37632998fbabfadc07348cb3575e9d82067c2/tests/support/derive-beneficial-rent-chunked-review.py' -o "$d/derive-rent.py"
test "$(git hash-object "$d/industry-registrar-route-review.mjs")" = 1067aad4bd2dbbf707026b337d1ffa5ab2fee99d
test "$(git hash-object "$d/rent-registrar-route-review.mjs")" = 54090a5d93ceac9af755f3b40cc2d72bfaac9357
test "$(git hash-object "$d/derive-rent.py")" = 4c4a7c69acce81a545911abcc9af522ef52e4ba4
test "$(git hash-object scripts/derive-industry-compact-review.py)" = aa2233bfbfd8c5ecf864742262f3229760be5bac
test "$(git hash-object scripts/derive-industry-registrar-input-review.py)" = 5a1a9479250151e7e9c7647e349086cef9fa1f0e
test "$(git hash-object scripts/derive-industry-first-day-review.py)" = e6780c67e5ff2c9332ad93d6bf849a438a7d6e76
python3 scripts/derive-industry-compact-review.py --archive "$d/original.zip" --output "$d/compact.json"
python3 scripts/derive-industry-registrar-input-review.py --archive "$d/original.zip" --compact "$d/compact.json" --output "$d/registrar.json"
python3 scripts/derive-industry-first-day-review.py --archive "$d/original.zip" --registrar "$d/registrar.json" --domestic "$d/domestic.json" --scope "$d/scope.json"
node "$d/industry-registrar-route-review.mjs" "$d/registrar.json" "$d/compact.json" "$d/scope.json" "$d/industry-route.json"
python3 "$d/derive-rent.py" --archive "$d/original.zip" --output "$d/rent-scope.json" --manifest-output "$d/rent-manifest.json" --bundle-output "$d/rent-bundle.json"
node "$d/rent-registrar-route-review.mjs" "$d/rent-bundle.json" "$d/rent-manifest.json" "$d/rent-route.json"
node scripts/c-registrar-source-pair-review.mjs "$d/industry-route.json" "$d/rent-route.json" "$d/binding.json"
echo "b4d0e739ffe766edf9d0bb62b9f7ebe33303c5c54864d5691717ea759a97f46d  $d/binding.json" | sha256sum -c
node scripts/c-native-registrar-parameter-plan.mjs "$d/registrar.json" "$d/rent-bundle.json"
npm install --prefix "$d/pglite" --ignore-scripts --no-audit --no-fund --save-exact @electric-sql/pglite@0.5.8
module="$d/pglite/node_modules/@electric-sql/pglite/dist/index.js"
node scripts/derive-c-registrar-exact-readback-review.mjs "$d/registrar.json" "$d/compact.json" "$d/rent-bundle.json" "$module" "$d/readback.sql"
