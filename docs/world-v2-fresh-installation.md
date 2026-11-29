# World fresh database installation

The reusable entry is `scripts/world-v2-postwar-installation-plan.mjs` in this
repository, the schema publication owner. World remains the authority for SQL
source bytes. The plan requires an explicit full World commit, a clean checkout,
the unchanged 23-migration manifest, and the complete 95-proposal inventory.
It does not use a historical H9/H10 checkpoint or patch an installed database.

This entry executes only into an empty, explicitly named disposable PostgreSQL
database. It is not a production release approval. The existing production
workflow, shared Supabase migrations, credentials and role enrollment remain
unchanged. Installation does not create a world, start a consumer or observe a
Clock. The runtime and source bindings must be verified separately.

## Plan and execute

Use the repository pins: Node 24.22.1 and pnpm 11.9.0. Install dependencies with
the frozen lockfile. From this repository, render a reviewable plan and the
exact source files into a new directory:

```sh
node scripts/world-v2-postwar-installation-plan.mjs \
  --source-root /absolute/path/to/clean/world \
  --candidate-sha FULL_WORLD_SHA \
  --output-directory /absolute/path/to/new/evidence/plan
```

The default contains 23 baseline migrations and 92 proposals. The two Clock
proposals are excluded: neither a clock service nor the test-only finite
observation is needed to install or start the ordinary runtime. The optional
`postwar-runtime-source-read-policy` is also excluded by default because it
requires a separately provisioned, restricted offline source-reader group.
For source initialization acceptance, explicitly add
`--include-offline-source-policy`; this selects 93 proposals and requires the
existing `world_v2_postwar_offline_seed_reader` group to be NOLOGIN,
NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE and NOREPLICATION. The installer
does not create that group or enroll online logins in it.

The native installation harness imports exactly the same plan and executable
API, using its owned local PostgreSQL adapter:

```js
const plan = await loadPostwarFreshInstallationPlan({
  sourceRoot,
  candidateSha,
  includeOfflineSourcePolicy: true,
});
const installed = await installPostwarFreshDatabase({
  plan,
  database, // existing local adapter: query(sql) -> {rows}
  receipt: async (record) => persistReceipt(record),
});
```

Allowed database names identify the existing isolated fixtures:
`econmind_install_*`, `postwar_clone_*`, `postwar_reference_<12 hex digits>` or
`formal_fresh_install_test`. An existing `world_v2` schema is rejected before
DDL. Supply the existing Supabase-compatible local prerequisites needed by the
immutable baseline, not a production connection. The native harness must
verify final pg_catalog owner, ACL, signature and execution-mode contracts,
normal restricted-role behavior, runtime startup and business read/write paths.
Returning `INSTALLED_NOT_RUNTIME_ACCEPTED` alone is not full acceptance.

Each baseline SQL and its `schema_release` row commit together. The row retains
the manifest's original `artifact_source_commit`, not the later World test
candidate. Each proposal keeps its original transaction wrapper and bytes.
Every step reports BEGIN followed by COMMITTED. A SQL failure or unknown
connection result stops immediately and records FAILED_STOP_RESULT_MAY_BE_UNKNOWN;
never retry automatically. A receipt-save error after COMMIT is explicitly
COMMITTED_RECEIPT_SAVE_FAILED_DO_NOT_REPLAY. Inspect the saved database and
receipt state before any further action; start another empty isolated database
for a clean-install retry. No downgrade or historical economic replay is used.

## Six source additions and ordering

All six files come from `World/database/proposals/` with immutable hashes in
`scripts/world-v2-postwar-proposal-policy.json`. No SQL is copied into a temporary
manual supplement and no original proposal is edited.

| Proposal                               | Responsibility and dependency                                                                                                                                                                                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canonical-json-scalar-fast-path`      | Preserves canonical JSON output and the existing baseline function privileges; requires baseline posting integrity.                                                                                                                                                   |
| `postwar-budget-frame-state-hash-once` | Historical current-frame reducer. Install after paged projection and **before** mixed Industry, pending-programme and Social application successors. Those successors intentionally supersede this older body. Appending it last would lose accepted Social behavior. |
| `postwar-office-seat-admission-once`   | Existing bounded seat/admission reader; preserves reader execution grant and current authorization checks.                                                                                                                                                            |
| `postwar-office-current-bundle`        | Private typed helpers and one publisher entry for financial/Social/Captain/Trade/Industry current documents; requires paged/current mappers and final Social prefix.                                                                                                  |
| `postwar-current-countries-bundle`     | Bounded multi-country publication using the prior bundle's private type/helpers; only the publisher entry receives EXECUTE.                                                                                                                                           |
| `postwar-mixed-current-page-dispatch`  | Preserves paged current-page status and consults the legacy reader only for NOT_PUBLISHED; requires paged projection and its legacy alias.                                                                                                                            |

Function replacements remain explicit catalog chains; they are not a generic
last-definition-wins registry. The final catalog has 168 declared function
contracts. Source pins and declaration checks are necessary, but final native
catalog and behavioral checks remain required. No performance claim or capacity
threshold change accompanies this installation completion.

Relevant checks:

```sh
POSTWAR_PROPOSAL_METADATA_SOURCE=/absolute/path/to/clean/world \
  pnpm exec vitest run tests/world-v2-postwar-installation-plan.test.ts \
  tests/world-v2-postwar-proposal-candidate.test.ts \
  tests/world-v2-postwar-production-preflight.test.ts \
  tests/world-v2-postwar-nov16-catalog.test.ts
pnpm typecheck
```

Record the exact companion and World commits alongside the native installation
receipts and application/browser results. Keep prior databases, backups,
unmerged local/GitHub branches and pending changes; this procedure never deletes
them or modifies the existing certificate feature.

## Empty and unavailable seat directories

The last installation step, `postwar-office-seat-absence-proof`, follows `postwar-office-seat-admission-once`. It replaces the existing bounded, same-principal seat reader while preserving its signature, owner and execution ACL. On an already installed candidate, review and apply only this guarded forward step to the intended isolated database. Verify the source bytes, existing function and effective access before proceeding. A verified empty directory produces an ordinary no-seat response. Missing projection or admission evidence remains an operational read failure.

For an authorized test clone that has completed the preceding installation, use the plan renderer above with the new immutable World commit. Check that its final step ID is `postwar-office-seat-absence-proof`, and verify the emitted numbered SQL document against that step's SHA-256. Record the original function identity, execution ACL, predecessor digest and economic checkpoint. Use the clone's private database connection with `psql -X --set=ON_ERROR_STOP=1` to execute that single rendered SQL transaction. Inspect the installed body, owner, ACL, and checkpoint afterwards. If the result is unknown, read back the function and ledger before considering another operation.
