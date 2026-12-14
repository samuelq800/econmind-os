# Activity Archive Beta acceptance and deployment handoff

**Scope:** two explicitly approved test identities on an isolated OS Beta. Only generated images, video and documents. Do not deploy to `econmind.group`, the World host, GitHub Pages or Stable/World Supabase. No automatic deployment, migrations or activation.

## Preflight and launch

1. **Hosting owner:** provide the existing authorized HTTPS Beta host and approved two-person access policy. The reviewed candidate requires a Node runtime on loopback plus a same-origin ingress for `/beta` and `/beta/*`. Ingress must not cache this namespace or drop the private cookie/authorization headers. Historical #149 contains a local-development proxy, not an online host; #150 is an edition switch, not a deployment.
2. **Supabase owner:** hand over the project name/ref and attest that Auth, PostgREST and private Storage are isolated from Stable and World. Install the minimal OS profile/active-SuperMe gate and two isolated test identities through the normal trusted account provisioning, then separately review/apply `supabase/proposals/activity_archive_beta.sql`. Do not copy Stable tokens, accounts, credentials or data. Set the matching two reviewed UUIDs in server and SQL allowlists; leave feature flags off until anonymous checks pass. Use a separate isolated OS login surface on the same origin that exchanges its own matching access token through `POST /beta/session`; never forward Stable bearer tokens.
3. Deploy the review-only Edge adapter from `supabase/proposals/activity_archive_beta_media` as `archive-beta-media` in the approved isolated project only. Use `index.deno.mjs` as the source of the Edge entrypoint and include `gate.mjs`. Verify live JWT acceptance, private bucket and non-upsert multipart compatibility with exact deployed versions. Set `ACTIVITY_ARCHIVE_BETA_MEDIA_ENABLED=true` only there, with the exact Beta origin. The service key belongs exclusively in the gateway and verifier's approved secret mechanism.
4. Run `node infra/beta/server.mjs` for the Beta origin with the existing `ECONMIND_BETA_*` settings bound to the isolated issuer. Set `ECONMIND_ARCHIVE_BETA_TESTERS` (two authorized UUIDs) and feature flags only after preflight. `/beta/archive` then appears beneath the authenticated Beta entry. Verify no corresponding main-site entry is deployed, anonymous/uninvited reads get 404, and responses cannot be publicly cached.
5. Open separate sessions as A and B. On A, privately submit one activity with school, place, date, count and the three generated files exported by `archive-synthetic-files.mjs`. Check that A cannot yet download pending files, and that B cannot see the record or its prior media links.
6. Trusted operator only: from a private process with `ECONMIND_ARCHIVE_SYNTHETIC_VERIFIER_ENABLED=true`, `ECONMIND_ARCHIVE_BETA_SUPABASE_REF` and an isolated credential in `ECONMIND_ARCHIVE_BETA_SERVICE_ROLE_KEY`, invoke `node infra/beta/verify-synthetic-attachment.mjs <approved-project-ref> <fixture-file-uuid>`. It reads the actual private Storage bytes and accepts only known generated fixtures after exact hash and size checks; the hardcoded Stable ref is denied. It is not a scanner for arbitrary content. No real files or credentials belong in logs or receipts.
7. Confirm A's metadata and exact verified bytes after refresh. Share explicitly with B, confirm matching readback there, then withdraw in A and request all prior attachment routes again in B's **same session**; expect 404. Record the deployed SHA, isolated project identifier, URL, statuses, checksums and timestamp. Do not call a fixture check a hosted pass.
8. Rollback: disable `ECONMIND_ARCHIVE_BETA_ENABLED`, turn off the database Archive control flag and disable/remove the dedicated ingress and Edge function if needed. Do not reconnect to Stable or change World gates.

## Reproduce locally

```sh
ARCHIVE_CHROMIUM=/absolute/path/to/working/chromium \
ARCHIVE_PGLITE_PACKAGE=/absolute/path/to/@electric-sql/pglite \
  node --test infra/beta/server.test.mjs infra/beta/verify-synthetic-attachment.test.mjs \
  supabase/proposals/activity_archive_beta.test.mjs \
  supabase/proposals/activity_archive_beta_media/gate.test.mjs
```

Node/PGlite exercise the actual role and visibility SQL, but Auth, PostgREST and Storage transport are isolated fixtures, not hosted Supabase. Install Playwright and Chromium to run desktop and mobile coverage. The exact Beta branch is excluded from automatic Vercel deployment; the Pages workflow does not publish this branch. Nothing here opens a real hosted Beta by itself.
