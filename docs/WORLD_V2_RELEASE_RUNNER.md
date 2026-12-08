# World V2 schema release runner

Status: `PREPARED_NOT_EXECUTED`.

This is the only main-site entrypoint for the reviewed World V2 schema chain.
It is manually dispatched, requires the literal confirmation
`RELEASE_WORLD_V2`, accepts only the configured project reference
`vimksjrhaxdpnkvgsavz`, and is serialized with every other production Supabase
workflow.

## Immutable source and transaction boundary

The workflow checks out the World repository at
`02f59be5026cdf2131eaf6e7fd907d5b87e987b3` from its canonical origin URL. It
rejects a dirty checkout, then invokes that exact checkout's
`loadWorldV2ReleaseHandoff` loader. The loader rechecks the 17 manifest-listed
artifact hashes and their historical Git provenance before this repository can
render any SQL.

Supabase's management query endpoint cannot preserve a transaction across
multiple HTTP requests. The runner therefore creates one request containing
one `BEGIN`/`COMMIT` envelope from that verified loader output. It does not
accept a migration path, SQL text, serialized handoff, project-ref input, or
database connection string. Inside the database transaction it requires that
`world_v2` is absent, captures a protected `public`/`auth`/`storage` catalog
fingerprint, applies all 17 artifacts and matching `schema_release` rows,
checks the exact ledger and 21 base tables, and rejects any protected-catalog
change before commit. Any failure before the commit rolls back the whole
release.

After commit, the same request returns only non-secret schema evidence: the
reviewed source commit, 17-row release ledger, and 21-table count. The
workflow verifies that response against its loader-derived expectation and
uploads the normalized evidence artifact. It never logs or persists a token,
password, database URL, request payload, or remote response body.
If the transport or evidence parser cannot establish that result, the release
workflow records `WORLD_V2_RELEASE_UNKNOWN`, fails, and never retries the DDL
automatically.

## Credential boundary

The workflow uses the existing protected `SUPABASE_ACCESS_TOKEN` repository
secret solely for the one Management API request. It does not use
`SUPABASE_DB_PASSWORD`, `supabase link`, `supabase db push`, dashboard SQL,
migration repair, reset, seed, or an application service-role key. If the
repository secret is absent or lacks permission for the fixed project, the
minimum missing credential is a server-held Supabase Management API access
token authorized to execute database queries for that project; it must be
configured as a repository secret, never supplied in a workflow input or
tracked file.

Dispatching this workflow is a separate publication decision. This source
slice neither dispatches it nor executes remote DDL. It does not initialize a
World, alter legacy site data, change browser permissions, or advance Gate B.

## Uncertain post-commit outcome

If the release request times out, the network disconnects, or the returned
evidence cannot be verified after `COMMIT`, do not dispatch the release
workflow again. Use the separate manual **Recover · World V2 schema release**
workflow. It performs one fixed-target, read-only Management API query from
the same reviewed source and returns one of these fail-closed classifications:

- `ABSENT`: no `world_v2` namespace was observed.
- `EXPECTED_RELEASE_METADATA_MATCH`: the exact 17-row ledger, 21 base-table
  count, and every expected table name match the reviewed source. This is
  schema metadata evidence only; it is not a World initialization, runtime
  health check, or Gate B approval.
- `CONFLICT`: a namespace exists but its metadata does not exactly match.

`ABSENT`, `CONFLICT`, malformed evidence, or a transport failure leave the
recovery workflow failed after preserving any available non-secret evidence.
They never trigger a DDL retry, repair, drop, seed, or mutation of legacy
schemas. Stop and obtain a new release decision for every non-exact outcome.

## Season 1 fixed 490-record release

The existing manual workflow adds `INSTALL_WORLD_SEASON1_490` and
`IMPORT_WORLD_SEASON1_490`. The Season 1 registration is empty. Even with
these confirmation strings, preflight fails before the workflow references
`supabase-production` or receives release credentials.

1. Preflight verifies current OS main and the dispatcher ID; the existing
   environment must have ID `29683682828`, accept only the exact branch
   `main`, require reviewer `samuelq800` (ID `258837680`), prevent
   self-review, and disallow admin bypass. It also verifies the exact
   registered World version and independent P0 review before merge.
2. The approved job rechecks GitHub and accepts a signed release bundle only
   for the dispatched manifest SHA-256. The manifest can be hashed before
   dispatch. An Ed25519 authorization from the registered issuer separately
   binds the exact GitHub run ID, operation, manifest, environment, World
   commit, target, database transport, broker definition digest, deadline and,
   for import, the fixed World permit reference and World manifest hash. Use
   authorization schema `season1-490-execution-authorization-v2` and signing
   domain `EconMindOS/season1-490-protected-execution/v2\n`. The existing
   qualified dispatcher and the sole production reviewer are distinct. The
   dispatcher is never inferred from repository write access.
3. The install operation uses the fixed broker output of
   `renderSeason1InstallBroker`. A separately authorized database registrar
   must have already provisioned this exact, target-bound program with
   sufficient native ownership authority to perform the required ownership
   changes. The installer has only narrow function access. Its transaction
   checks the database identity, current H0, canonical seed, catalog fingerprint
   and 23-entry baseline, applies the four Git-pinned proposals in order and
   records them in the same transaction. A separate read-only session checks
   the catalog and H0 both before and after. Repeating the exact install sees
   the same 27-entry ledger and returns `ALREADY_INSTALLED`. The receipt-only
   upgrade requires proof of the three exact legacy entries and their source
   commit.
4. The import operation verifies the installed catalog and calls the reviewed
   World import API with its immutable simulation source and a registered,
   signed import-only permit whose server-enforced deadline cannot outlive the
   OS release. The World API writes the batch as one immutable source attachment.
   A distinct database login reads the stored source and compares all 490 keys
   and per-record hashes, the full package digest and H0. An exact repeat
   returns `ALREADY_IMPORTED`. Neither operation calls the admission publisher,
   creates a seat, submits a command or advances time.

The supplied workflow accepts no SQL, project, role or connection string via
dispatch. The operator's approved TLS bindings must identify the exact
installer, publisher and independent reader at the pinned project. Enrollment
of those identities, the registrar's fixed broker, the issuer key and the
World permit remain release prerequisites. The workflow creates no login or
external grant. Its protected bundle and per-role passwords are named
references only until existing release authority enrolls the actual bindings.

### Database transport registration

The tracked registration must bind exactly one `transport` with `mode`,
`host`, `port` (the string `"5432"`), `projectRef` and `database`. The
issuer signs the same object as part of the execution authorization. The
independent target receipt's `tlsHost` must match that registered endpoint.
The signed database fingerprint still comes from the PostgreSQL system
identifier, database name and database OID. The fixed install, import and
audit routines continue to verify that fingerprint against the live primary.

Use `supavisor-session` on the IPv4-only hosted runner only after the existing
database authority has verified the exact project's shared session endpoint
and role bindings. Do not derive the hostname from a region. Configure
`supabaseRootCaPem` with the public Supabase Root 2021 CA. The runner pins the
CA's DER SHA-256 and verifies the exact TLS hostname without a downgrade or
alternate host. The wire username is `ROLE.PROJECT_REF`. After connecting,
the runner checks the unqualified, non-elevated PostgreSQL login and confirms
that the same backend retained the session probe and both explicit SQL
timeouts. The backend must also report TLS for its own session, covering
the pooler-to-PostgreSQL connection. Session setup uses SQL on the
established connection. All three identities use separate connections.

If the hosted session endpoint cannot meet these conditions, keep the release
unregistered. A separate reviewed change may place only the protected job on
an existing trusted IPv6-capable runner and explicitly sign `direct` with the
fixed direct hostname. Preserve the job's `supabase-production` environment
and the existing GitHub-only preflight. Prove IPv6 routing and strict TLS before
enrolling the transport. Verify the same restricted logins and independent
target and H0 readback before any write. No runner or direct fallback is
selected automatically.

[Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
and [SSL verification](https://supabase.com/docs/guides/platform/ssl-enforcement)
describe the two routes.

A failed or missing post-commit receipt leaves the outcome unconfirmed. Use
the independent audit login to read `audit_season1_simulation_schema()` and,
for import, the fixed World readback RPC. Reconcile the observed catalog and
all source hashes against the signed manifest before deciding whether a
fresh approval is needed. Neither workflow retries a production write
automatically. The registrar verifies the target-specific rollback reference
before issuance. This workflow has no general rollback command.

The original World #222 review was submitted after merge. The recorded
review cannot satisfy the current World P0 requirement. No production
registration, dispatcher, signing key, registrar, or audit binding is
implied by the implementation. The repository's current P0 policy requires
an independent pre-merge approval and provides no retrospective registration
or waiver here.

To exercise the protected operation in isolation, build World worker and core
at the pinned merged checkout with its own Node/pnpm, and use the checked-in
fixture against a fresh loopback PostgreSQL 17 container. The fixture
requires `WORLD_V2_RELEASE_SOURCE_ROOT`, `SEASON1_FIXTURE_SEED` (the already
verified canonical opening seed artifact), `SEASON1_FIXTURE_CONTAINER` with
the documented `econmind-490-disposable` label and digest, and
`SEASON1_FIXTURE_TLS_CA` pointing to the disposable PostgreSQL TLS CA.
Issue the fixture server certificate for `localhost`, enable TLS in the
container, and keep its listener on loopback. Run
`node --max-old-space-size=4600 scripts/test-world-v2-season1-490-execution.mjs`.
The test uses synthetic GitHub evidence and a disposable signing key.
