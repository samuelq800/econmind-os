# Isolated H0 Observer SCRAM Commissioning Candidate

Review-only experiment. It must not be used as a production installer or an amendment to the pinned World proposal. Upstream role/transaction checkpoints are from World commit c809a0e2b5ddb54ac577faada9c19f729e4e6a53, database/proposals/season1-h0-observer/install.sql, SHA-256 31f5023aa546a14b90c9d1fb77d918a1f97b2ff8aa86baa92474c794aeae4d71. The test is the role/bootstrap subset, not an endorsement of unchanged World catalog, ACL, admission, or receipts.

## Proposed insertion and transport

One pinned connection and transaction, after fixed observer role creation under the NOLOGIN bootstrap and before resetting it. Add only the fixed pg_temp helper used in test.cjs; it is a security invoker (never security definer), validates format, applies to one hard-coded role, and converts errors to a fixed code without rendering the input. On the same client, run the static SELECT with a single prepared/bind parameter. Drop the helper before resetting role and continue the existing release checks and bootstrap membership revocation/drop. A malformed/unavailable secret or denied write aborts the transaction; never substitute a no-password install. If commit acknowledgement is uncertain, use original-ticket independent reconcile, never rerun DDL.

Use separate authorized secret delivery channels for the installer and the independent readback identity. A high-entropy password stays in the protected secret provider and reader process memory; the installer receives only a SCRAM verifier through an approved confidential channel, materialized only in memory. The verifier is sensitive too. No credential in Git, issue, command line, output, receipt, Actions inputs/artifacts/cache, or debug streams. Do not serialize SQL plus argument or full driver errors; receipt only needs identity/binding evidence. Keep reader login connection separate and locked, require exact login/effective role/OID and a repeatable read read-only transaction.

## Actual tested boundary

Native PostgreSQL 17.12 listener on 127.0.0.1 only; host authentication HBA uses scram-sha-256 (no trust). Initialize with test-only fixture_admin password disposable-admin-test. For native package reproduce with @embedded-postgres/linux-x64@17.12.0-beta.19 or a matching PostgreSQL 17.12 binary. Launch server on TCP 57483 with h0.observer_commission_fixture=isolated-only, log_statement=all and log_parameter_max_length=0, log_parameter_max_length_on_error=0. Run:
  node ./test.cjs /absolute/path/to/node_modules/pg /absolute/path/to/postgres.log

Verified by test: correct and wrong password; actual TCP; precommit invisibility; malformed input and failure after revocation roll back without a new login; exact new OID; read-only identity; absence of bootstrap/role memberships; cannot SET ROLE to registrar and registrar cannot ALTER observer; full randomized password, verifier and salt absent from captured core server log.

## Production go/no-go gates

Require reviewed source and updated signed manifests for modified behavior; no change to the approved/pinned artifacts. Secure transport and secrets provenance require separate approval. Require same isolation test on the full version-matched World candidate, with strict TLS and deployment-real authentication. Verify separately that the actual connection pool, provider observability and audit extensions (including nested DDL instrumentation and bind/error parameters) cannot log either credential, before sending a real credential. Do not disable shared audit/observability or alter project auth modes as a workaround; Team Lobby must not be affected. Core-loopback test is not proof of the managed pipeline. Do not use an unverified safe-looking default.
