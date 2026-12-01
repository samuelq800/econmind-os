# Season 1 country preference — local preview

Status: website release authorized on 2026-10-18; explicitly approved Supabase migration ACTIVATED. Website publication is tracked by the matching GitHub Pages workflow. No World allocation or real country preference was submitted during testing. Immediately before release, read-only production verification found all 70 countries available and zero reserved; future real team submissions change availability normally.

## Preview

`http://localhost:3047/season1/countries/preview`

Connected local page: `http://localhost:3047/season1/countries` (sign in with an existing account; real saves enabled). The `/preview` route remains an explicitly labelled in-memory demo and cannot save production records. Both share the same Season 1 hero scene, globe artwork, motion, navigation, world map and selection presentation.

Start the connected preview with `node scripts/preview-season1-connected.mjs`. It reads only the existing public `anon` browser key from the local Supabase CLI, uses the existing first-party HTTP gateway and starts Next on port 3047. No service-role or management credential is passed to the frontend or saved to disk.

Development-only fixture route; production rendering calls `notFound()` and does not render the demo (a static host may serve that not-found file with HTTP 200). An exact development-only shell exception for `/season1/countries/preview` keeps simulated data separate from account/onboarding providers. All real Season 1 routes retain their normal account gates. The old `/live-auction/country-preview` fixture was moved, not retained as an Auction entry.

The actual entry is Season 1 Lobby → Country Selection, at `/season1/countries`. It is a sibling of `/season1/my-team`, not an embedded lobby panel or an Auction subpage. The three pages share a Season 1 workspace navigation. The lobby links to Country Selection beside My Team, and My Team links through the same navigation. The preview uses the same map/selection presentation with an explicitly labelled in-memory adapter. It does not claim to verify production authentication, Supabase Realtime delivery or production migration activation.

Demo controls: member count, recruitment lock, captain/member view, competing reservation. All 70 countries start available, matching the verified initial production state; the conflict control can demonstrate a competing selection. Reload resets all demo choices.

## Behavior and boundary

- Captains must satisfy both stored captain user ID and current captain membership; ordinary members/admins cannot bypass captain checks.
- Require >= 3 actual current members, recruitment locked, mutable team status, active authenticated account and existing Season 1 gate.
- One active preference per team; unique partial index prevents two teams reserving the same code in the season, including simultaneous submissions.
- A failed change leaves the old preference intact. Expected previous code prevents stale browser tabs silently overriding another selection. Same-code retries are idempotent.
- Unlocking recruitment, dropping below 3 members, or dissolution releases the preference. Requalifying requires a fresh choice; no automatic reclaim.
- Captain removal and member self-leave use unchanged existing RPCs. Recruitment lock is not a roster freeze. Captain succession remains supported.
- Availability exposes only country codes/occupied flags and the caller’s own team preference. No other team identity, submitter ID, private roster or message is returned.
- Direct table access is revoked with RLS enabled. Only guarded functions can read/write. Private helper functions are not callable by participants.
- Realtime invalidation uses existing authorized team/member channels; fallback is coordinated by the existing single-flight refresh controller (15 seconds connected, 5 seconds disconnected with backoff, paused while hidden). No preference rows are broadcast.
- Country preferences are OS registration intentions only. No World economic, legal, runtime, office, official country-assignment or execution data is imported or written.

## Images

Source repository: `samuelq800/econmind-os-world-simulation`.
Pinned commit: `1a40309601074fe37fa3526f66a0b5c0beedb308`.
Source: `apps/world-web/src/assets/country-scenes/{01..70}.png` and `index.json`.

`lib/season1/country-catalog.json` records all 70 names/codes, native dimensions, original PNG SHA256, output SHA256 and index provenance. Images are illustrated planning scenes, not photographs or authoritative allocations. Country 52 is Zorin, matching the supplied screenshot.

`scripts/import-season1-country-scenes.mjs` reproducibly imports native-resolution quality-90 WebP and 480px quality-82 thumbnails. Original PNGs are cached only in the system temporary directory. No cropping, repainting or external substitute photos. About 48 MiB total output; thumbnails are lazy-loaded and full scenes are requested only for the selected country. Asset URLs honor the existing GitHub Pages base path.

### World map

The page now includes a full-map overview above the selection panel, using the same pinned World repository's `apps/world-web/src/assets/asterra-satellite-terrain-v8.png` and `apps/world-web/src/map-lab/land-partition.json`. `scripts/import-season1-world-map.mjs` builds a self-contained SVG with embedded optimized terrain, original boundaries and all 70 matching code labels. `lib/season1/world-map.json` records sources and SHA256 provenance. Open Full Map opens the full-size asset. This is geographic reference only, not a map of reservations or World allocations.

## Local verification

- TypeScript: `node node_modules/typescript/bin/tsc --noEmit`.
- Unit/regression: `node node_modules/vitest/vitest.mjs run`.
- PostgreSQL 16 disposable **season1_test** database: `scripts/test-season1-country-preferences.sql`, which includes existing lifecycle/admin/name-reuse regressions, new migration twice, authorization checks, idempotency, conflict rollback, member removal/leave, handover, release and requalification.
- `scripts/test-season1-country-concurrency.mjs`: two simultaneous authenticated captains submit the same country; exactly one active reservation.
- `scripts/test-season1-country-preview.mjs`: Playwright desktop/mobile interactions, 70 cards, reserved choices disabled, name search, manual code entry, successful save, unlock/member-count release, captain-only controls, competing-selection error and no horizontal overflow. Set `PLAYWRIGHT_MODULE` to an installed Playwright module path if not installed in this checkout.
- Screenshots visually reviewed in `/tmp/econmind-country-preview`.

The previous implementation passed disposable PostgreSQL lifecycle/preference and concurrent-claim checks. Those SQL files are unchanged in this route/map revision. Updated frontend checks include map provenance and all 70 labels, sibling navigation, account policy preservation, the development-only preview boundary, desktop/mobile screenshots and unchanged country-selection interactions. The disposable database server was stopped; the requested local preview remains running.

The migration `supabase/migrations/20261018000000_season1_country_preferences.sql` was applied to the explicitly authorized main OS project `vimksjrhaxdpnkvgsavz` through `scripts/publish-season1-country-preferences.mjs`, not a broad migration push. Migration SHA256: `cff17eb443601e9d1053db01790efe2549e327e976f04ff4572d3a00560fa87e`.

Production checks: exact ledger statement digest matched; guarded RPC grants, RLS, private helper restrictions, unique partial index and automatic-release triggers verified; anonymous read/write HTTP requests denied with 401/42501; preference table contains zero records. The migration transaction compared all existing team/member row fingerprints and captain-remove/member-leave/recruitment-lock function definitions before/after, and would have rolled back on any difference. Preflight contained 57 teams and 127 memberships. No test reservation was created and no World runtime tables were read or written.

`scripts/test-season1-country-release.mjs` additionally executed the exact publisher transaction in disposable PostgreSQL 16 and verified its independent readback and no-replay branch. All local behavioral/concurrency tests remain separate from production activation evidence. Real authenticated browser save, multiple production browsers' Realtime propagation and user acceptance are NOT RUN; a qualified captain must sign in to exercise the real workflow. Website release still requires separate user authorization.

## Confirmed country registration

Apply the pending Supabase migrations to the designated isolated environment before enabling navigation. The forward migration installs the allocation ledger, the member lookup and the two preference guards in one transaction. It checks both predecessor definitions from migration `20261018000000`. Existing preference RPCs retain their identity and grants. Installation creates zero assignments. [Forward migration](../supabase/migrations/20261129000000_season1_country_registration.sql)

The release operator needs the approved fixed plan, the matching private season snapshot, confirmation references for both batches, and a backup of the target. Treat the 15 owner-confirmed saved choices and the authorized draw for other unselected locked or full teams separately. Recheck roster, account, season, existing preferences and allocation conflicts immediately before import. Keep plan data, identity references and database credentials out of repository history.

In the owner's trusted release session, call `public.import_season1_country_allocations($1::jsonb,true)` with the fixed plan as a bound parameter. Review every returned row. Reuse the exact plan for the authorized write with `false` and check the resulting country, provenance and number of inserted rows in the same transaction. Roll back that transaction if reviewed and returned rows differ. A subsequent identical import must insert zero rows. Publishing a country and publishing an office seat have separate authorities.

The ordinary client calls `public.get_world_preseason_my_country()` with its real authenticated session. Two current members of the same assigned team see the same geography link. A member without a confirmed allocation remains unbound. Table access, the hash helpers, import and rollback are restricted to their database owner. This migration clears inherited default-object grants on its new objects. It makes no changes to schema-wide defaults or World roles.

For application rollback, disable the new navigation entry and retain recorded assignments. To reverse an approved import, use the same owner session and original verified plan with `public.rollback_season1_country_allocations($1,$2::jsonb)`, then confirm the removed count and inspect unaffected batches. For an explicitly approved full schema withdrawal, first roll back all owned batches, verify the table is empty and restore the previous application. The compensating script checks for changed preference RPCs and refuses to drop a table that still has assignments or dependencies. Record any approved schema compensation in deployment history before the next migration. [Schema rollback](../scripts/rollback-season1-country-registration.sql)

### Owner preflight and batch scope

Export the current assignments in the owner's private environment at the same repeatable-read snapshot as the team, membership and preference data. Use parameter binding with `$1 = 'season-1'`. Resolve exactly one season and keep its UUID with the snapshot.

```sql
select id::text as "seasonId"
from public.world_preseason_seasons
where code = $1;
```

After checking the expected schema and ledger exist, bind the verified UUID as `$2`. The aggregation produces the planner's `existingAllocations` array, including an empty array when that verified season has zero rows.

```sql
select coalesce(
  jsonb_agg(
    jsonb_build_object('teamId', a.team_id::text, 'countryCode', a.country_code)
    order by a.team_id
  ) filter (where a.team_id is not null),
  '[]'::jsonb
) as "existingAllocations"
from public.world_preseason_seasons as s
left join public.season1_country_allocations as a on a.season_id = s.id
where s.code = $1 and s.id = $2::uuid
group by s.id;
```

Require exactly one result row and preserve `snapshotHash`, `expectedTeamHash`, `expectedMembershipHash`, `protectedCountryCodes`, and the fixed country order. If a query fails, the season changes, or a present ledger cannot be read, stop before import. Restrict private exports of team-country mappings to the release owner.

For a staged write, archive the complete reviewed plan and the exact canary subset. Once the remainder has been imported, rollback must compare **every currently stored row belonging to that batch** against the fixed complete plan. An obsolete canary subset will fail the full-batch guard and must never be used to roll back the expanded batch.

### Publish the confirmed-country map entry

Before enabling the Pages build flag, verify the registration migration and the
same-origin country endpoint with an ordinary member, a member of another team
and an unassigned member. From My Team, check the country again after signing
out and back in. On the public OS site a confirmed country opens on
`https://world.econmind.group/index.html?atlas=explorer&country=NN`. Private
trials continue serving the map on the OS origin. The lookup and its bearer
stay on the OS origin.

Set the repository variable `NEXT_PUBLIC_WORLD_COUNTRY_NAVIGATION_ENABLED` to
`true` for the verified deployment and rebuild Pages. To roll back the entry,
clear this variable and rerun Deploy Website with `frontend_only=true`. The
World office entry has its own activation and same-origin service requirements.

An enabled Pages build requires the same-origin country route to return its
private, uncached HTTP 401 JSON response to an anonymous request. A mismatch
stops publication before any optional database steps. Ordinary-member
acceptance separately exercises authenticated lookups.

## Publishing the player site

The World map links to the Season 1 My Team page. The public map can be used without signing in. The country reader and the player's active office seats each have their own authorization check.

Pages builds the player from the immutable World commit in the `player` job of `deploy-pages.yml`. It uses the World repository's lockfile and toolchain. The job validates the build with `node scripts/check-world-web-public-base.mjs /world-player/` before packaging it. The website embeds the office from `/world-player/season1-immersive/index.html`; the public atlas remains on `world.econmind.group`. To roll back the static bundle, revert the World pin and corresponding OS client changes together, then publish the previous verified build with the existing frontend-only Pages workflow.

Keep `NEXT_PUBLIC_WORLD_PLAYER_ENABLED` unset until the registered Node service has passed authorized seat, cross-country, receipt and restart checks through the OS origin. When enabling it, set the reviewed `NEXT_PUBLIC_WORLD_PLAYER_DEPLOYMENT_REF`; Pages also checks that an anonymous read of `/v1/current-seat` returns the registered handler's private authentication error. Country navigation retains its separate opt-in and endpoint check. If either service becomes unavailable, disable its corresponding switch and republish the website with `frontend_only=true`. No database migration or season clock is required for a static rollback.
