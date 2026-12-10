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

These tests exercise the adapter against mock database sessions, with isolated
Ed25519 keys. They do not exercise SQL proposal DDL against PostgreSQL or attest
the provider’s real permissions. Review the inactive SQL and run positive and
negative isolated native PostgreSQL checks (including the H0 installer’s exact
catalog/permission baseline) before any production enrollment.
