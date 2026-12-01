# Season 1 player entry preview

The local preview serves the real static OS export. All account, team, country, and seat responses come from the loopback fixture. The office iframe verifies the fixture identity and has no command service.

From this branch, run:

```sh
pnpm install --frozen-lockfile
GITHUB_PAGES=true NEXT_PUBLIC_BASE_PATH='' \
NEXT_PUBLIC_SITE_URL=https://econmind.group \
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4317 \
NEXT_PUBLIC_SUPABASE_ANON_KEY=season1-local-fixture \
NEXT_PUBLIC_SUPABASE_PROXY_URL='' \
NEXT_PUBLIC_WORLD_PLAYER_BASE_PATH='' \
NEXT_PUBLIC_WORLD_PLAYER_ENABLED=true \
NEXT_PUBLIC_WORLD_COUNTRY_NAVIGATION_ENABLED=true \
NEXT_PUBLIC_WORLD_PLAYER_DEPLOYMENT_REF=FIXTURE \
pnpm build
node scripts/preview-season1-player-entry.mjs
```

Open [the fixture launcher](http://127.0.0.1:4317/fixture) and click through from the homepage. The fixture accounts are `player@fixture.invalid` (two active offices), `solo@fixture.invalid` (no team), `waiting@fixture.invalid` (awaiting country), `country@fixture.invalid` (country confirmed, no office), and `failure@fixture.invalid` (team read error). All use the local-only password `preview-only`.

For repeatable browser checks, stop the running preview and run:

```sh
node scripts/preview-season1-player-entry.mjs --test
```

Use a locally installed Playwright and Chromium. The browser runner only supports the email fixtures. Set `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` when using a harness outside the project's dependencies. It blocks external traffic. The two World switches in the build command apply to the loopback fixtures only.

To check the production-shaped export, build separately without the fixture URL and key and with both World switches set to `false`. Run `node scripts/verify-legal-static-build.mjs` afterward to check the public deep-link anchor.
