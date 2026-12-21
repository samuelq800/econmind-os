# Christmas Post and EM-Pet

This change extends [Christmas TV](christmas-tv.md) and [the last delivery](christmas-delivery.md). It uses the existing red truck, TV, driver, green box, hand tracking, music and camera policy. New copy is in English. The release is coordinated with [EM-Pet #2](https://github.com/EconMind/EM-Pet/pull/2).

## What a member sees

| Beijing time | Homepage | Member actions |
| --- | --- | --- |
| Dec 19–24, 2026 | Make a wish | Sign in to seal a letter. Save an optional calendar reminder for Dec 25 at 09:00 Beijing time. The snowflake, palms-together gesture and **Play Mile 25** all lead to the original snowy road. |
| Dec 25, 2026 at 00:00 through Jan 1, 2027 | Hold palms together for one second or tap the prompt or snowflake | Retrieve a sealed wish or write one before the journey. A wish is optional. Follow the driver, unload the parcel, untie it and lift the lid. The letter and music box appear together. |
| After collection | Open again | Reopen the letter without repeating the drive, or use the snowflake to replay. The medal wall holds the companion, downloads and connected desktops. |
| From Jan 2 at 00:00 | Regular homepage | The event closes. Earned charms and desktop settings remain available. |

- Guests can watch and open the parcel with the built-in wishes. Signing in returns them to the relevant step. Only a registered, active member can access member posts, a private letter or a permanent award. Viewing mode cannot act on someone else's behalf.
- No camera is required. The automatic request is video only. A modal, departure, background tab or completed gesture stops the stream. The delivery retains tap and keyboard controls. Meet the driver offers a shortcut when the drive is slow or an image fails.
- Signing in does not publish anything. **Seal my wish** saves up to 120 characters in an owner-only letter. **Public wish** opens a separate blank form. **Publish to members** immediately shares one post with registered members, including possible appearance in another member's delivery. A removed public post consumes its slot. Admin deletion, unique hearts and the existing expiry job remain in effect. No prior Beta post is widened automatically.
- Only the intent survives a same-tab sign-in for 15 minutes. Drafts are held in memory. The static calendar contains no personal text. The private message is returned to the owner's open-card request only during the gift window. The server checks the window and account, without attesting gameplay or requiring a gesture.
- Both Windows and macOS links appear on the opened gift. An explicit **Claim your charm** persists the medal. Repeated requests return the existing award. Existing desktop codes remain private and reusable.

The walk is available to visitors as well as members through 23:59:59 Beijing time on Dec 24. A session started before midnight can finish all four objectives. Returning to the tree then offers the delivery. The existing WebGL view is preferred. A slow GPU, missing WebGL or a failed drive image can fall back to the same controls, clues, sounds and ending using Canvas 2D.

## Release order for an authorized operator

1. Check the Christmas migrations through `20261221010000_em_pet_codes.sql`, existing RLS, the active expiry job, the Dec 19 to Jan 2 calendar and pg_cron. Check the target ledger before applying anything. The first new migration stops if the original calendar or cleanup prerequisite is missing.
2. Confirm the target, backup and review for the [operator files](../scripts/christmas-2026/). Run **01-preflight** first. Only READY permits **02-install**. ALREADY_INSTALLED skips directly to **03-verify**. Stop on mismatch or error. **02** applies only 20261221210000, 20261221211000 and 20261221212000, and records the original migrations atomically. After **03** returns PASS, apply **04-superme-admin-pets** for 20261221230000. It verifies its own grants before commit. Never replay the individual source migrations on top of the operator files. Do not run test fixtures in production. The website preserves the original game and Beta board until the final board migration exposes the readiness flag.
3. Verify the website on staging and check the release assets before activating any new download. The default is the [published 1.0.0](https://github.com/EconMind/EM-Pet/releases/tag/v1.0.0) MSI and universal ZIP. [1.1 Beta](https://github.com/EconMind/EM-Pet/releases/tag/v1.1.0-beta.1) remains optional. Both legacy builds lack a Windows publisher signature and Apple notarization. Keep OS protections enabled.
4. Pages checks the [1.2.0 Beta 1 sign-in preview](https://github.com/EconMind/EM-Pet/releases/tag/v1.2.0-beta.1) against the four digests in `lib/em-pet-releases.json`. Set `NEXT_PUBLIC_EM_PET_SYNC_TAG` to select a future compatible release published by EconMind/EM-Pet. A beta stays separate from the primary download. The Pages check validates the GitHub channel, publication state, official URLs, size, and hosted SHA-256 metadata for the x64 EXE, x64 ZIP and universal macOS ZIP. A missing or mismatched release falls back to 1.0. External download overrides are ignored. A portable preview can have a macOS ad hoc integrity signature and GitHub build provenance without conferring Windows publisher trust or Apple notarization. Check those separately before a stable update.
5. Set `NEXT_PUBLIC_EM_PET_SYNC_TAG` to `off` and rebuild to hide the sign-in preview. Clearing the variable restores the verified preview if available. The primary download remains 1.0.0 until a later stable tag is explicitly selected. This leaves installed software unchanged. Reverting the website preserves existing tables, scheduled erasure, the legacy RPCs and awarded medals. Do not downgrade installed apps automatically or roll back by deleting data. To pause the event, use the existing Christmas mode switch.

The existing event switch and memorial priority remain in force. After the deadline the hourly jobs remove public wishes, hearts and private letters. A daily job expires desktop links. Keep cleanup enabled during rollback. Undo access changes through a reviewed forward migration that restores the previous functions and preserves the database ledger, real awards and user content.

## Superme access

The server checks the active account and existing `is_superme_platform_admin` designation for the owner of each approved device. The built-in crest and the music box are the complete current EM-Pet catalog. Role-only pets appear on the wall and sync without a claim. They never create award rows or transferable codes. A normal admin, a Beta user or another browser account cannot confer this access. On the next successful sync, removal of the designation removes the role-only pet. Existing offline copies remain usable until a refresh. Real awards and manual redemptions survive. A Superme member can still open the parcel and collect the permanent medal on Dec 25.

## Device permissions

The client opens `https://econmind.group/em-pet/connect/` with a one-way digest and expiry in the URL fragment. Never approve a request someone else sends. The user matches the eight characters with the desktop and confirms the signed-in account. The request lasts ten minutes with one minute of clock tolerance. The device-only key stays in the OS credential store and is sent directly by the client to the collection RPCs. Supabase roles have no direct access to the private grant table.

Each account has up to ten active or pending connections. A grant lasts 180 days. The desktop can retrieve only supported charm identifiers and disconnect itself. No website login session or private letter crosses that boundary. Website sign-out does not revoke a previously approved desktop. Revoke one under **Connected desktops** or sign out of the app. Offline cached items remain until reconnection. An explicit disconnect removes synced items on the next successful refresh. Manual redemptions remain independent.

## Verification

The Christmas database checks workflow uses disposable PostgreSQL 17 instances. One job runs the guest, member, device and Superme journey. The other runs the exact operator files, intentionally corrupts the third source to check transaction rollback, retries cleanly and compares the ledger with all four source hashes. These are isolated fixtures with simulated authentication and cron. Always check the intended project's receipts independently.

- Run `pnpm typecheck`, `pnpm lint` and `pnpm test`. The new tests cover receipt isolation, intent expiry, delivery timing, download channels, browser routing and the shared desktop test vector.
- Use a fresh disposable PostgreSQL cluster for `psql -X -v ON_ERROR_STOP=1 -f tests/sql/christmas-letters-and-pet.sql`. The test includes earlier migrations, fake identities and a cron stand-in. It exercises the cutoff, member versus guest access, approval scopes, deletion, retry, device activation, quotas and revocation.
- Build static exports at both the domain root and `/econmind-os`. On phone and desktop, test a signed-out letter, private versus public visibility, a second device, a tab crossing midnight, no camera, delayed permission, backgrounding, slow network, missing road imagery, a retry after a lost response and reopening after a claim.
- Before any rollout, repeat with real staging auth, native keychains, the actual release files and correctly signed updates. Local results do not establish production migration or deployment status.
