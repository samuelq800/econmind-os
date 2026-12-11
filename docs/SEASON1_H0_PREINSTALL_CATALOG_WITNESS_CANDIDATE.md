# Season 1 Stage-0 catalog witness (review only)

This candidate supplies only the independent `readBefore(expected)` service for OS #179.
It does not enroll a role, sign a real production proof, run SQL, add or enable any
workflow or secret, or supply `season1ObserverStage0`. The SQL is an inactive
proposal deliberately outside the migration allowlist.

## Production prerequisites

1. Apply any separately reviewed and approved DDL only through the protected owner
   process. Register the resulting witness login and OID, and grant only USAGE on
   `season1_h0_witness` and EXECUTE on its fixed helper. The proposal creates an
   unusable LOGIN (PASSWORD NULL) intentionally: supply the secure credential to
   the approved witness provider separately. Never use the ownership session or
   a Supabase PAT as the witness login.
2. Register the exact helper-definition SHA-256 from the enrolled database and the
   distinct `WORLD_STAGE0_CATALOG_WITNESS` principal, credential reference, policy
   digest and public Ed25519 key. Ship only these non-secret facts. Protect the
   signer and database secret separately from release issuer, registrar and reader.
3. Pass the existing strict PostgreSQL transport and the independently scoped
   witness credential to the connection. The collector requires an authenticated
   session, pinned witness OID, pinned helper definition and read-only repeatable
   read, then checks the full 23-row baseline ledger and no installed H0 objects.
   The helper only returns state and both digests; it does not expose the raw
   physical database identity or relation data.
4. Create the short-lived signed proof only for the approved run’s expected
   manifest/ticket/target. The helper must refuse stale or unknown catalog state.
   An admin dashboard screenshot, fixture, or success reaching the pooler is
   not a production witness receipt.

## Candidate verification

```sh
node --test scripts/test-season1-h0-preinstall-catalog-witness.mjs
```

The catalog boundary can also be rehearsed against in-memory PGlite (provide
only a local, trusted module path):

```sh
node scripts/test-season1-h0-preinstall-catalog-witness-pglite.mjs /absolute/path/to/pglite/dist/index.js
```

This rehearsal proves the review proposal refuses a catalog with public
`pg_control_system()` privilege and applies narrowly scoped ACLs in the
isolated fixture only. It also confirms that invoking the helper as the
admin rather than the witness is rejected. Do not revoke an environment's
global ACL to make enrollment pass. The test does not show a valid live
Supabase target, login, or positive full-catalog attestation.

These tests exercise the adapter against mock database sessions, with isolated
Ed25519 keys. They do not exercise the positive live probe against PostgreSQL cluster identity or attest
the provider’s real permissions. Review the inactive SQL and run positive and
negative isolated native PostgreSQL checks (including the H0 installer’s exact
catalog/permission baseline) before any production enrollment.

## Review decision when the platform grants PUBLIC control access

In the verified production baseline the release ledger matched (23 rows), but
`pg_control_system()` was executable by PostgreSQL PUBLIC. The direct DB-login
candidate in this PR intentionally rejects that setting. Removing a grant only
from the witness role does not override the effective PUBLIC grant. Do not
change a global ACL, remove the check, or treat the baseline as an enrollment.

A separately reviewed service-bound witness profile could leave these controls
unaltered. Keep the PostgreSQL transport and signer in the isolated witness
service, not the Actions job. The service has a distinct principal and signing
key, and only exposes a fixed attestation operation. Its database identity must
remain independent of the registrar, broker and receipt reader; the runtime has
no production write credential or generic SQL API. Its authenticated database
session is verified against the reviewed TLS route and the enrolled role OID,
database and backend nonce. A read-only repeatable-read transaction runs a
fixed query to compute the same physical-target fingerprint, the exact 23-row
ledger digest and complete absent-prerequisites predicates. It returns no raw
system identifier, catalog rows, credential, or caller-selected query result.

The service must independently authenticate the Actions caller and verify the
exact registered repository/workflow/main commit/first run attempt/native
environment approval and signed manifest. Reject arbitrary digest requests:
reconstruct the target, ticket, run and manifest bindings before signing, and
refuse drift, denied access, unknown reads or observations older than one minute.
Return only the existing Stage-0 signed witness envelope. This profile proves
the job's usable surface is a narrow service, not that the underlying database
role lacks privileges inherited from PUBLIC. Its isolation, approved signer,
fixed SQL and rejection tests must be reviewed before any enrollment. No such
production service or credential is enrolled by this PR.

### Isolated service contract status

The candidate service boundary is implemented in
`scripts/season1-h0-preinstall-witness-service.mjs`. It accepts only the fixed
canonical request shape, capped at 4 KiB (8 KiB authorization header). The
boundary checks the authenticated caller and independently supplied GitHub
approval against the fixed repository, first protected main-branch attempt,
reviewer, exact target and signed manifest. It requests a fixed catalog
observation without passing request arguments, signs only a matching result
younger than 60 seconds, and checks the signature before returning it.

```sh
node --test scripts/test-season1-h0-preinstall-catalog-witness.mjs scripts/test-season1-h0-preinstall-witness-service.mjs
```

Ordinary PR CI runs these 26 service/collector and 28 OIDC Node cases, plus the native approval fixture and the disposable PGlite ACL
rehearsal in the observer job. It does not attest a live provider: authentication,
GitHub approval retrieval and the fixed PostgreSQL probe remain explicit
provider callbacks in the implementation, exercised only with mocks.

For a future OIDC integration of this service, grant `id-token: write`
**only** in the approved `observer-protected` job of #179 after review,
never in observer preflight and never in ordinary PR CI. The current protected
job has only read permissions; its YAML is intentionally unmodified here.
Validate the exact protected-job audience, issuer/JWKS and expiry at the
provider, not merely claims returned from a test callback.

Green runs from before the CI wiring did not execute the focused witness suites.
Require the named witness-contract step and disposable database step from the
new pull-request head before describing the hosted checks as verified.

### GitHub Actions OIDC adapter candidate

`scripts/season1-h0-witness-actions-oidc.mjs` verifies RS256 via the single
official issuer and bounded HTTPS JWKS endpoint. It pins the reviewed exact
subject/audience, immutable environment node ID, repository/owner IDs, main
ref, workflow source SHA, approved dispatcher, first run and protected job
`check_run_id`. The service must enroll those run/job facts from independent
native records; the JWT cannot choose them or substitute for native approval.
The exact GitHub subject is an enrollment input, not assumed from a legacy
format. Key URLs in headers, wrong/ambiguous keys, invalid windows and mismatched
caller bindings fail closed.

```sh
node --test scripts/test-season1-h0-witness-actions-oidc.mjs
```

The 28 cases use generated local RSA keys, not GitHub identity tokens. They
validate the adapter independently of the approved GitHub job, live private
routing or secrets. The commitment to a native check-run ID does not by itself
look up that job in GitHub; the enrolling provider must authenticate and verify
the unique actual `observer-protected` check run separately.
See [GitHub OIDC reference](https://docs.github.com/en/actions/reference/security/oidc)
and [issuer discovery](https://token.actions.githubusercontent.com/.well-known/openid-configuration).

### Independent native approval adapter

`scripts/season1-h0-witness-native-approval.mjs` takes the authenticated
caller’s run and check-run IDs, verifies the unique active `observer-protected`
job in attempt 1, and re-reads deployment approvals, live main, the protected
environment/branch rules and pinned World installation template. The manifest
comes from an enrolled read-only provider, not the HTTP body. The adapter uses
the existing `prepareScopedH0ObserverProgram` and `requireObserverTicketAssignment`
to verify the exact approved signed digest, World source and observed allocation.
It returns only the binding needed for the catalog witness, never SQL, credentials,
or an execution handle.

```sh
node scripts/test-season1-h0-witness-native-approval.mjs /path/to/pinned/observer-source
```

The fixture uses the real readiness verifier with synthetic GitHub responses
and an ephemeral manifest issuer. Its success proves the read-only verification
contract, not live provider enrollment or an actual approval.
