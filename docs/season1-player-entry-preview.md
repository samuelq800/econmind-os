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

The fixture includes `organizer@fixture.invalid` with administrator access to
`/admin/world/`. It can open or pause office entry through My Team and change
the Team Lobby opening time in UTC. The browser check verifies that pausing
closes an already visible office, stops seat lookups on refresh, and allows
the player to enter again after reopening.

The entry setting requires the Season 1 World entry control migration,
which initializes the setting in Preparing. The registered simulation
clock and command service require their own activation and operator controls.

To check the production-shaped export, build separately without the fixture URL and key and with both World switches set to `false`. Run `node scripts/verify-legal-static-build.mjs` afterward to check the public deep-link anchor.
