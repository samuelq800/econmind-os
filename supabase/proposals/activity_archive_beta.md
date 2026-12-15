# Activity Archive Beta backend candidate

This is a private-staging design, not a release migration. The SQL lives outside `supabase/migrations` and defaults to disabled, even if applied to a disposable development database. No release flag is enabled. The protected Beta server includes the proposed browser UI, but there is no public Stable route. Do not apply it in the production database, put real student media in it, or expose a Storage service-role credential.

## Identity and records

- Reuses the actual Supabase JWT `auth.uid()`, `auth.users`, account suspension and existing SuperMe designation. Exactly two explicit private tester slots must be configured; a platform admin without the SuperMe designation, a third SuperMe without an allowlist slot, an inactive account, and ordinary members are denied. See [the protected server runbook](../../infra/beta/ARCHIVE-PILOT.md).
- Records begin as owner-only drafts; authors may save privately, or explicitly authorize League sharing. The second eligible tester sees shared records only while both viewer and author remain eligible. There is no admin read-all exception for private records.
- Updates use an expected version; all metadata writes, reservations and visibility changes are limited to the owner through checked RPCs. Withdrawal commits a visibility change without waiting on cleanup, even if an old edit form is open.
- School, location, date, count and notes are stored as activity metadata. This cut does not add reports/moderation beyond attachment review, custom school/category catalogs, URL evidence, upload cleanup, public sharing or inline media playback. Do not treat it as parity with the local Archive UI.

## Attachment and gateway contract

1. Reserve a bounded attachment on a private/draft activity. The RPC returns an opaque path controlled by the database, never a user-supplied object name. The client may try an authenticated non-upsert upload to that exact unexpired reservation only. Storage permissions prevent replacement, direct reading, URL signing, and client deletion; a restrictive policy protects the Archive bucket even if another bucket has broad permissive rules.
2. A separate trusted verifier must examine the actual file bytes before setting the file to ready; the SQL also requires a matching object and matching stored MIME and size. The pilot includes a host-independent, synthetic-only verifier; it is not configured or tested on real hosted Supabase. Do not mark files clean on the basis of a client claim or Storage metadata alone. Keep rejected and incomplete files unavailable, clean them with a controlled retention policy, and never open document/ZIP contents inline by default.
3. The review-only attachment gateway in `activity_archive_beta_media/` uses the caller’s JWT for `activity_archive_beta_authorize_file` on each GET/HEAD/Range, verify the JWT account via Auth, then call the service-only `activity_archive_beta_resolve_file` using that resolved viewer ID and the requested file UUID. The gateway never trusts a viewer ID from the client. Resolution rechecks permission and returns the opaque locator to the gateway alone. It retrieves the exact authorized object with the server-held credential and streams it with `Cache-Control: private, no-store` and safe MIME / download handling. The locator and service credential must not leave the gateway; never issue a signed URL. Newly authorized reads fail after withdrawal has committed; data already delivered and a stream authorized before withdrawal cannot be recalled. Ensure browsers and service workers do not retain media offline, including on previously installed app shells.

The Deno Edge adapter is intentionally outside `supabase/functions` and not included in `config.toml`. It also requires `ACTIVITY_ARCHIVE_BETA_MEDIA_ENABLED=true`, one exact `ACTIVITY_ARCHIVE_BETA_ORIGIN`, and the same isolated project's Supabase URL, public key and server-only service-role key even after the database gate is opened. Without these, it makes no upstream requests. The media URL is `/functions/v1/archive-beta-media/{file UUID}`; GET/HEAD require a viewer bearer header. A browser should use an authorized fetch rather than placing credentials in the URL; do not point a native video element at a bare file URL and expect bearer headers. Test actual storage protocol compatibility and the signing configuration in staging before considering any UI wiring.

Before promoting, validate the SQL against an isolated, version-matched Supabase stack, including the Storage API's actual non-upsert insert requirements, verifier metadata fields, and visibility after withdrawal and changing account state. If direct authenticated insert is incompatible with Storage without a select grant, use a scoped upload gateway; do not restore direct Storage SELECT. Test expiry, reclaim of incomplete or deleted records, backup/restore, real cross-account browser reads and credentials, large files, and mobile upload reliability with synthetic media only. Confirm the member definition with the project owner before real enrolment.

## Reproduction

```sh
ARCHIVE_PGLITE_PACKAGE=/absolute/path/to/node_modules/@electric-sql/pglite \
  node --test supabase/proposals/activity_archive_beta.test.mjs supabase/proposals/activity_archive_beta_media/gate.test.mjs
```

The test uses a fresh in-memory PostgreSQL engine with a minimal mock of Auth, League and Storage relations. It runs the intact SQL as a database owner, then switches to database roles to verify permissions and actual policy behavior. The combined case sends HTTP requests through the same media handler and uses the installed SQL for the live permission check, then verifies a Range fetch succeeds before withdrawal and returns 404 without contacting Storage afterward. Separate media tests cover secret isolation, redirects, strict Range responses, CORS, and deny-by-default configuration. Upstream Auth and object bytes are fixtures; this is not an actual Supabase Storage HTTP, JWT, Deno deployment or end-to-end browser test.

### Native browser API seam (isolated review candidate)

`activity_archive_beta_client.mjs` is an inert browser adapter, not imported by either
OS shell. Pass an explicit `enabled: true`, the Supabase origin/public client key,
and a callback that returns the fresh access token from the existing OS Supabase
session. Never give it a service-role key. It creates/saves/withdraws drafts,
reserves the exact file locator, uploads once with the member's own bearer and
`x-upsert: false`, and reads via the private media gate only. No signed or public
URL is created. Standard fixture uploads are limited to 6 MiB; larger/resumable
uploads are not implemented. A successful transfer is still pending trusted
verification; reload state before retrying an unconfirmed upload or sharing.
This adapter does not cache/retain bytes; a caller that creates a disposable blob
URL must revoke it when leaving the view, losing access, or withdrawing.

The adapter fixture routes REST and Auth synthetically, executes the actual
proposal SQL/RLS in disposable PGlite, and uses an in-memory byte store behind
mocked Storage HTTP. It exercises member upload, owner-only verified read,
consented league read, and withdrawal denial before any subsequent byte retrieval.
This is not a hosted Supabase Storage integration test. Before a release, separately
test real PostgREST payloads, Storage multipart/uploader behavior, gateway JWT/CORS,
the trusted content-verification worker, retry/reload handling, and the final OS
Beta UI on a disposable Supabase stack. This proposal does not enable any system.
