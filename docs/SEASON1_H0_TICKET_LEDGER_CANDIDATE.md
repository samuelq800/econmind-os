# Season 1 H0 ticket ledger candidate

Review only. This change supplies a PostgreSQL-backed implementation of the
existing H0 observer ticket callbacks with a disposable schema fixture and a
test. It does not register identities or a release, add a workflow, apply a
migration, send a management request, or initialize H0. Nothing consumes it
from production.

- A separate allocator binds the unique ticket to a run and intent before
  signing; it cannot edit or delete a row.
- The claimant can execute a single catalog-qualified function but cannot
  overwrite or read back the ledger. A claim on an expired, unmatched or
  already consumed ticket returns false.
- Separate witness access is SELECT-only. Readback binds the original ticket,
  run, manifest and native approval. A matching claim proves the claim,
  not that the database install completed. The caller must also use the
  existing target-bound observer to reconcile the actual installation.
- The production caller must prove independently authenticated connections.
  Giving two objects or two aliases the same role is insufficient. Do not
  ship the fixture role grants as a production migration.

## Isolated reproduction

Install the pinned `@electric-sql/pglite@0.5.8` package in a temporary workspace,
then run:

```sh
node scripts/test-season1-h0-ticket-ledger-candidate.mjs /absolute/path/to/pglite/dist/index.js
```

It uses only an in-memory PostgreSQL instance. It tests wrong-run and expiry
rejection, duplicate non-overwrite, a lost acknowledgement after a committed
claim, separate privileges, and independent readback. This does not replace
parallel hosted PostgreSQL testing or credential/session attestation.

## Keep blocked on production until verified

The protected GitHub job and Supabase are the proposed two ends. The pooler
from the project dashboard is only a candidate for restricted PostgreSQL
sessions. Validate strict TLS and the exact target/role before relying on it.
The initial owner SQL submission is separately bound to the fixed Supabase
Management API endpoint by the existing registrar contract. A pooler password
cannot substitute for its scoped Management API credential and independent
attestation. Verify the live owner's session/transaction evidence, the native
approval and signed bundle, the independent ticket witness, and the readback
connection separately. Do not put plaintext credentials in Git.

## Bound-connection candidate

The bound adapter accepts two separately authenticated connection handles
and a trusted registration containing the exact login names, PostgreSQL
role OIDs, database, and SHA-256 of the approved claim routine definition.
Each operation verifies its session before its fixed SQL. The claim session
can call the claim routine but cannot read or modify the tables directly.
The witness session starts a read-only transaction, can read both tables, and
cannot call the claim routine or modify either table. The receipt-facing
interface contains only the witness read call. Registration, role enrollment,
pool opening and deployment remain outside this adapter.

The second disposable PGlite test checks real SQL catalog privileges,
separate role identities, duplicate claim rejection, and readback; the
fixture simulates the login identities and does not prove live TLS.

```sh
node scripts/test-season1-h0-bound-ticket-ledger.mjs /absolute/path/to/pglite/dist/index.js
```
