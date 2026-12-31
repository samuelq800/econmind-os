# Postwar production prerequisites: render-only handoff

## 2026-11-16 candidate increment (not installed or production-approved)

The expanded policy inventories **88 proposals**, selecting **86 non-Clock**
proposals and **159 distinct final function contracts**. It appends FX quote
read (`1782340c`), TEST_ONLY finite Clock observation (`42675048`, excluded),
and Social application prefix (`0cf40e28`). The older counts below describe
historical candidates, not this increment.

The prior 153-contract count omitted two existing Social helpers:
`postwar_social_complete_prefix(text)` and
`postwar_current_social_witness(text,text)`. Their original contracts are now
explicit so six Social forward replacements have exact predecessor chains.
Together with two FX and two new Social functions this gives 159. Six replaced
functions retain owner/ACL/OID semantics; this inventory is not execution proof.

Both `isolated-world-clock` and `postwar-test-only-finite-clock-observation`
remain `EXCLUDED_*`. The finite bridge's four contracts and private guard owner
are inventoried for explicit isolated-clone selection only; they do not enter
the default catalog or minimum role handoff. This renderer grants no role,
installs no SQL and activates no Clock. It preserves the historical fixed
production binding unchanged. Frozen source hashes and per-function contracts
are in `world-v2-postwar-proposal-policy.json`.

Actual combined-candidate clean-Git inventory, installation, upgrade and native
readback remain separate required evidence. File-copy metadata tests establish
only agreement with frozen SQL bytes. No production acceptance follows from
this candidate inventory.

This candidate lives in the companion release owner's repository. It does not
register a migration, approve P0 code, obtain a credential or execute SQL.
`world-v2-postwar-production-preflight.mjs` verifies the complete clean World
commit `8cbe03cc125a0e59d380cd9198110f7e438c70ab`, exact tree, origin, all 23
registered migration bytes and six proposal hashes. It then writes a fixed,
read-only catalog request, SQL and expectation JSON to a fresh output directory.

```sh
node scripts/world-v2-postwar-production-preflight.mjs \
  --source-root /absolute/clean/world-candidate \
  --output-directory /absolute/fresh/handoff
```

The query uses a READ ONLY repeatable-read transaction and ends with ROLLBACK.
It reads PostgreSQL catalogs only: schema/table/column shape, RLS, trigger and
policy hashes, function identity/owner/security-definer/search-path/body hash,
PUBLIC execute, selected server-role flags/memberships and reader privilege
shape. It never selects application rows, identities, JWTs, seed content,
function bodies, role settings or passwords. A function definition hash is an
observation, not an automatic equivalence or release approval. Missing namespace,
roles and objects are returned as missing; no repair is attempted.

Six proposals exist in this source, but they are not six mandatory migrations:

- `runtime-read-binding-storage` is the seat/admission boundary.
- `runtime-admission-publication` depends on it and provides the controlled,
  signature-verified permit entry. SQL byte presence does not verify a signature.
- `postwar-office-derived-read` depends on both plus existing authorization and
  entitlement baseline tables; runtime receives only bounded function EXECUTE.
- `postwar-runtime-source-read-policy` is optional offline original-source
  access. Its separately reviewed `world_v2_postwar_offline_seed_reader` NOLOGIN
  group is not created by any of these proposals. Do not enroll online readers.
- `current-authorization-writer-preparation` is optional default-deny context,
  not a functioning authority publisher or a bounded-reader hard dependency.
- `isolated-world-clock` is inventoried and explicitly excluded. No Clock schema
  or start is necessary to publish these H0 read projections.

Definer owners and privilege groups remain NOLOGIN. An existing bounded login
can be considered for reuse only after actual privilege shape and its approved
connection/Hyperdrive binding are checked. The catalog boolean alone never
proves that binding or permits a login, membership, credential or grant change.
No new runtime principal is named by this handoff. Existing public dataset
reader roles are not substitutes for the bounded runtime identity.

The existing `.github/workflows/release-world-v2-schema.yml` demonstrates the
owning `main-site-release-chain`: immutable reviewed source, fixed target,
`supabase-production` serialization, precondition/readback evidence and stopping
on an uncertain outcome. Its historic fixed release cannot install these new
proposals. The next step is a separately reviewed exact migration/release delta
in this repository, preserving default-deny policies and immutable history.
Do not run generic backend deployment or execute all inventoried proposals.

Rendered status is always `RENDERED_ONLY_PRODUCTION_NOT_VERIFIED`. This program
has no fetch, database driver, token lookup, production execution, dispatch,
rollback execution or deployment switch. Production observation and acceptance
remain NOT_VERIFIED until the owning approved channel actually runs the catalog
request and reviews its result. No production check was run to prepare this code.

For the next, expanded batch, append `--candidate-sha FULL_40_HEX_SHA`.
That mode requires a clean checkout at exactly that SHA and inventories the
explicit twenty-two-proposal policy, including Captain, Finance, Social custody,
MATCH/current-read, Industry and Trade. The policy itself deliberately has
`sourceCommit: null`: the final World candidate has not been selected here.
Observed SHA/byte counts bind a selected immutable candidate and never approve
its SQL. The original no-SHA mode remains the historical six-proposal 8cbe
handoff; it cannot establish completeness for the expanded batch.

The policy records a dependency review order, renamed H0 reader function and
fixed NOLOGIN owner/publisher/reader requirements. It grants nothing. MATCH
requires Social custody and existing canonical command helpers; current Social
pages require the H0 derived-reader proposal; Industry requires the original
production/canonical helper migrations. Operational writer lease/queue/commit
lock privileges and source-issuer enrollment remain separately reviewed; they
are not inferred from inaccessible definer-owner privileges. All proposals
remain unregistered and production NOT_VERIFIED in both modes.

The expanded inventory now includes Finance capacity and mixed-source originals,
complete Social prefix reads, complete no-posting financial current reads, and
physical opening-history reads. `sourceRoleDeps` maps every required role to its
actual source proposal, including transitive dependencies; denied-role names and
the controlled admission session-name prefix are separate context, not enrollment.
The fixed extractor rejects a new role reference even when no object name changed.
All twenty-two entries remain source proposals; production review is `false`.
No new final SHA is selected by this policy. Use the final clean immutable World
checkout with `--candidate-sha` only after it is supplied; do not reuse an older
checkpoint as evidence for this batch.

The minimal release gaps are: finish the exact candidate check/review; review and
register an exact companion migration delta through `supabase-production`; verify
the existing bounded reader/Hyperdrive binding and actual signed admission; then
prepare the existing Cloudflare release with its previous Worker version retained.
Required configuration names are `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `RUNTIME_MODE`,
`POSTWAR_READ_CONFIGURATION_JSON`, and `POSTWAR_READER`. Names do not prove secret
presence, binding approval, disabled query caching or connection-role privileges.
The current source config still declares `RUNTIME_MODE=HOLD` and no
`POSTWAR_READER`/admitted-read configuration.

Network approval and environment publication are separate: approved GitHub access
still has unapplied cloud environment draft revision 6 and observed CONNECT 403
at `api.github.com:443`, before token permissions can be evaluated. The draft is
not published by these scripts. `api.cloudflare.com:443` additionally needs
explicit network access for provider version/settings/binding reads and, only
through the reviewed release channel, a later publication/rollback. No provider
request, network-policy change, credential request or deployment occurs here.

The nineteenth proposal adds a direct inventory-source V2 attestation and new
read version over the existing immutable inventory documents/pages. It does not
rewrite their legacy version or imply current stock. Its dependencies are the H0
bounded-reader and physical opening-history proposals. The latest Finance mixed
source proposal derives its private all-country index directly from the admitted
stored seed; it depends on Finance capacity/custody, not Social projection roles
or H0 read data as economic authority. Both additions remain unregistered and
production review is `false`.

This second candidate adds `social-intake-authorization` after Social custody,
with the separate `world_v2_social_intake_lock_reader` NOLOGIN privilege group.
Its fixed lock function uses the existing private Social owner and bounded
metadata only; the group receives function EXECUTE, with no membership enrollment
or authority/entitlement UPDATE grant to online readers. The new inventory is
23 baseline + 20 source proposals (43 files), and the delta selects 19 non-Clock
proposals. These counts belong to the second candidate, not the sealed
62261b5c/1118bd3 package or its independent evidence. No uncommitted source is
rendered or approved here.

## FX candidate: 44 source files, 20 non-Clock proposal transactions

The FX candidate extends the prior `498e01a` Social catalog. Its fixed inventory
is **23 registered baseline + 21 unregistered proposals = 44 source SQL files**.
The non-Clock review delta contains **20 proposals**. The previous 43/20/19
counts and all rendered predecessor packages remain historical evidence and are
not overwritten. `isolated-world-clock` remains the last inventory entry and is
excluded from the generated catalog target objects and non-Clock delta.

`postwar-day-one-fx-custody` directly depends on
`runtime-read-binding-storage` and `runtime-admission-publication`, plus baseline
0002 immutable history, 0011 current authorization, 0013 entitlement, and 0016
opening seed. The reviewed object inventory is:

- Three fixed NOLOGIN groups: `world_v2_day_one_fx_source_owner`,
  `world_v2_day_one_fx_source_publisher`, and
  `world_v2_day_one_fx_source_reader`.
- Four immutable/RLS tables: `postwar_day_one_fx_source_original`,
  `postwar_day_one_fx_quote_original`, `postwar_day_one_fx_source_revocation`,
  and `postwar_day_one_fx_quote_revocation`.
- Ten functions: `postwar_day_one_fx_require_role`,
  `postwar_day_one_fx_admission`, `postwar_day_one_fx_quote_canonical`,
  `publish_postwar_day_one_fx_originals`, `lock_postwar_day_one_fx_original`,
  `revoke_postwar_day_one_fx_source`, `revoke_postwar_day_one_fx_quote`,
  `lock_postwar_day_one_fx_current_authorization`,
  `lock_postwar_day_one_fx_revoked_authorization`, and
  `lock_postwar_day_one_fx_intake_binding`.

The candidate SQL constrains initial publication to H0 of the fixed new GCU
World/seed and adopted policy/receipt/source hashes. Its reader and publisher
receive fixed function EXECUTE; only the inaccessible owner reads originals.
All four new tables declare ENABLE and FORCE RLS with an exact-World owner
scope and immutable history triggers. This metadata does not prove a signature,
runtime role enrollment, 70-country quote installation, native test success,
production catalog state or deployment approval. No LOGIN, membership,
credential, balances, admission, lease or Clock is generated by this renderer.

Render an explicitly selected **clean immutable World candidate** into a new
directory, using the companion's pinned Node 24.22.1 toolchain:

```sh
bash /workspace/.cloud-setup/run.sh econmind-os bash -c '
  cd /workspace/.cloud-setup/worktrees/postwar-social-release-preflight &&
  node scripts/world-v2-postwar-production-preflight.mjs \
    --source-root /absolute/clean/world-fx-candidate \
    --output-directory /absolute/fresh/fx-catalog \
    --candidate-sha FULL_40_HEX_WORLD_SHA
'
```

This command only writes the read-only catalog query, request, expectations and
hash-bound inventory. The existing World `postwar-schema-delta.mjs` can consume
this companion policy to render a separate 20-transaction review package; it
also executes no SQL, excludes Clock, and records transaction/failure recovery
boundaries rather than promising an automatic global rollback. Actual schema
installation and any production release remain separate, unapproved actions.

## Decimal validator forward-fix: 45 source files, 21 non-Clock transactions

The next candidate adds `financial-posting-decimal-validation` before FX custody:
**23 unchanged registered baseline + 22 unregistered proposals = 45 source SQL
files**, with **21 non-Clock transactions**. The prior 44/21/20 FX review package
remains immutable historical evidence. Clock is still excluded.

This is an explicit collision with the already installed
`world_v2.validate_financial_posting_payload(jsonb,world_v2.financial_posting_batch)`
from `0009_world_v2_posting_payload_integrity`, not a new function slot. The 0009
artifact remains byte-identical, SHA-256
`88d54a0abccc91e23a1384c5cff4fe2918671169db6e2c67fc9a6440a6cdfa11`.
The new proposal has no tables or roles. It uses CREATE OR REPLACE to correct
only the double-backslash decimal separator to `[.]`; the amount precision,
positive-value, exact balance, account, currency, counterparty and canonical
shape checks remain byte-identical. Its immutable source SHA-256 is
`dde9725df3ad327f52ffb85686c4eae2a3d21cfbf08e65eed6a1047da363ff82`.

`namedFunctionReplacements` records the exact qualified signature, 0009 dependency,
and predecessor/successor raw SQL declaration hashes. The loader verifies the
registered baseline and that the replacement changes exactly that one literal.
These are raw source hashes, **not** `pg_get_functiondef` catalog hashes; do not
compare the two representations as though their bytes were equivalent. The
catalog request includes this function name and its actual identity, owner,
definition hash and PUBLIC EXECUTE observation. Before any approved installation,
require the expected existing signature and review the actual predecessor;
missing or unexpected definitions stop the release. CREATE OR REPLACE preserves
its existing owner and EXECUTE ACL; read back both after the reviewed change.
The ordinary function-conflict stop rule remains in force, and no grant or
function-owner change is implied.

FX custody now explicitly depends on this forward-fix. The function declaration
receives its own single transaction in the review delta. A failure before known
COMMIT may roll back only that transaction; prior commits remain. An uncertain
COMMIT stops without retry, and committed outcomes require a separately reviewed
forward-fix. Neither the old migration checksum nor existing sealed evidence is
rewritten. Isolated native evidence is tracked separately: actual posting or
quote observations do not convert a whole-test failure, or a source-only package,
into a native or production PASS.

## Mixed FX current-read companion policy (final World SHA pending)

This revision inventories **23 registered baseline + 31 unregistered source
proposals = 54 SQL files**, with **30 non-Clock proposal transactions**. It
selects no final World commit (`sourceCommit: null`, `finalCandidateSelected:
false`) and does not render or replace a sealed candidate package. In particular,
the previous 078/checkpoint package remains predecessor evidence. The immutable
World SHA and exact source bytes must still be supplied to the existing renderer
from a clean checkout before any new review package exists.

The nine additions are separate from the older H0/no-posting paths:

| Proposal                                      | Required predecessor proposals                                               | Fixed function / permission difference                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `postwar-social-startup-seed-header`          | Social custody                                                               | `lock_social_startup_seed_header(text,text)`; existing Social owner computes the actual stored seed SHA at startup, source reader gets metadata EXECUTE, never raw payload SELECT.                                                                                                                                                             |
| `postwar-finance-social-source-publication`   | Finance mixed source + Social custody                                        | Three exact publication/verification signatures; existing Finance/Social publishers and owners only. The fixed cfc country derivation manifest is data provenance, not a signature or role enrollment.                                                                                                                                         |
| `postwar-day-one-fx-history-read`             | FX custody + Social custody + Finance custody                                | One eleven-text-argument committed-quote reader under a new inaccessible NOLOGIN history owner. Existing three source-reader groups receive EXECUTE only; private exact-World SHARE locks use owner column grants with `WITH CHECK(false)`, not runtime UPDATE.                                                                                |
| `postwar-mixed-current-projection-read`       | Complete Social prefix, FX custody/history and startup header                | Six exact signatures and two append-only derived page tables. Bounded reader gets only the six-argument page function; publisher gets fixed Social publication. Complete Budget/Social/FX frames and actual posting hashes distinguish current global head from the last Social state origin.                                                  |
| `postwar-mixed-financial-current-publication` | New mixed-current store + existing financial bounded originals               | One three-text-argument publisher. Finance/CB derived balances, TGA/GCU and reservation capacity use the same genuine replay snapshot and independently checked SQL originals; no reader financial-table SELECT or old no-posting fallback.                                                                                                    |
| `postwar-social-mixed-match-publisher`        | Existing MATCH, FX custody/history and startup header                        | `publish_social_operating_mixed_match_due(text,text,text,text)` uses the existing fixed Social publisher and canonical queue path, complete prefix and pending-plan binding. It does not authorize an actor or depend on a UI cache.                                                                                                           |
| `postwar-bounded-journal-read`                | Committed FX history reader                                                  | `read_postwar_bounded_journal(text,text,text)` reuses the inaccessible history owner; only Social/Finance source readers get EXECUTE. Exact held head/admission/host/permit, maximum H256, 512 batches, 64KiB each/1MiB total and nonzero-inventory refusal; no raw reader table grants.                                                       |
| `postwar-bounded-prefix-read`                 | Bounded journal reader                                                       | `read_postwar_bounded_prefix(text,text,text)` reuses the history owner/journal locks, returning complete World command/event/COMMITTED-receipt sets. Only Social/Finance source readers get EXECUTE; no raw table grants or country/family filtering.                                                                                          |
| `postwar-office-recovery-read`                | H0 metadata reader + Social intake authorization + Finance/FX custody groups | `read_postwar_office_recovery_binding(text,uuid,text,text,text,text,text,text)` is nonlocking READ ONLY metadata under the existing projection owner. EXECUTE goes to actual intake privilege groups: Finance budget reader, FX reader and **Social intake lock reader**, not Social source reader. Exact command capability remains required. |

The JSON policy contains each full qualified signature, owner, SECURITY DEFINER
mode, fixed `pg_catalog` search path, PUBLIC EXECUTE expectation and named
EXECUTE groups. The source extractor rejects signature, owner and execution-mode
drift. The render-only catalog query adds exact-signature OID observations,
missing roles, actual named-role EXECUTE, unexpected direct EXECUTE grantees and
owner/mode/search-path observations. These observations do not prove approval,
cryptographic admission, credentials, connection bindings or successful runtime
execution. Inherited memberships still require the separate role observations
and owner review. No source function body or application row is returned.

Historical committed FX is deliberately different from new settlement: later
quote expiry/revocation does not erase an already COMMITTED event/receipt/quote
binding. A new FX command must still pass the unchanged current custody gate.
The old no-posting current paths remain closed when their assumptions fail;
new current publication is absent/unsupported rather than a fabricated EMPTY or
an H0 balance relabeled as current.

Rollback review is metadata only. Each addition records pre/post signature,
owner/ACL, policy and trigger hash checks, and a separate operational prerequisite:
stop new publication, drain the one consumer/borrowers as applicable, inventory
queued/FINAL outcomes, and preserve all immutable originals, publications and
economic history. A known uncommitted transaction can roll back only itself.
An uncertain COMMIT stops for readback, without blind retry. After committed FX
or MATCH, do not delete events, restore pre-FX balances, drop required history
readers, or start another consumer to bypass a queue head. Release reversal or
forward repair requires its own reviewed companion channel. This tool emits no
rollback DDL and grants no approval to execute one.

The journal baseline tables `financial_posting_batch` and `inventory_posting`
do **not** have RLS enabled. This additive proposal does not globally enable it.
Its exact-World/host/permit checks run inside the fixed definer; the reused owner
remains NOLOGIN with no members, and operational readers lack raw table grants.
The new policy declarations alone are not an RLS isolation claim. Catalog and
rollback review must check actual relrowsecurity flags, function identity/ACL,
owner flags/memberships and direct reader privileges together. A role enrollment
or raw SELECT workaround would change that boundary and is not authorized here.

The complete-prefix addition holds the existing journal H/admission/host/permit
locks, checks up to 256 events, commands and COMMITTED receipts, and retains all
unknown/correction/foreign-country frames for strict Core replay. It bounds raw
event payloads at 64KiB and raw command payloads at 16KiB; serialized history
plus raw financial payloads must fit 1MiB. Returned data is not a replay-ready or
authority token. A missing, oversized or incomplete prefix closes; rollback
cannot substitute a raw reader SELECT grant, discard frames or alter versions.
The catalog request also observes baseline command_submission/command_receipt
metadata for these explicit owner column grants. Final World SHA remains pending.

The recovery metadata function fixes the READ ONLY-to-row-lock incompatibility
without granting a write/lock capability to recovery. It checks exact JWT subject,
World/country/office, seat and revision, **command** capability, entitlement and
immutable admission/permit. An arbitrary office capability or the generic seat
header is insufficient. Existing Finance/Treasury intake pools already use the
Finance-budget/FX groups; Social intake uses its separate intake-lock group and
must never gain Social source-reader membership as a workaround. The original
legacy mode remains default until the explicit postwar recovery option is set.
Rollback requires draining recovery requests and retaining submissions, queues
and FINAL receipts; missing metadata cannot prove a write did not commit.

## 2026-11-08 source-only integration update

The explicit-candidate inventory now contains **79 proposal files**, including
one excluded `isolated-world-clock` proposal. Together with the unchanged 23
registered migration sources this is 102 inventoried source files, or 101 SQL
files in a package that excludes Clock. These are source counts, not installed
objects, approved migrations or successful office operations. Historical counts,
fixed candidates and provider observations above remain historical.

Two additional proposals reuse existing Industry roles and tables:

- `postwar-industry-power-service-source` follows utility custody, first-day
  source, run history and work publication. It publishes actual E03 POWER staff
  originals and replaces the exact first-day reader and WORK publication
  functions without changing their owners or EXECUTE groups. A person-day is a
  labour unit; the source is not a manufacturing recipe, WORK, payment or energy
  delivery. Existing source/admission/revocation and complete-prefix guards remain
  required. The source-revocation fence must be installed before guarded runtime
  transactions, although its review-order entry follows these declarations.
- `postwar-industry-power-service-current` follows that source and mixed Industry
  current effects. It replaces only the exact Industry-original helper and
  RUN/WORK reducer contracts. Committed historical staff originals do not become
  invalid because of a later target-source revocation. Current action guards
  remain separate. Zero journal effects still require complete frame validation.

The catalog loader names all four replacement chains explicitly and rejects
missing/reversed predecessors, changed signatures or ACL drift. This is not a
last-definition-wins rule. No new roles, memberships, raw reader grants or source
facts are generated by the companion package.

Captain's private immutable `postwar_captain_allocation_options(jsonb,text)` is
owned by the existing projection owner, has PUBLIC EXECUTE revoked and has no
reader EXECUTE grant. It returns bounded registered reason references, not an
allocation approval. Its declaration precedes the H0 and paged readers that use
it. The adopted new-scenario capital remains 70 total, seven buckets of 10; this
metadata change does not reissue capital or modify an existing world.

First-day refinery selection is now source-based: the current mapping contains
21 actual REFINED_FUEL facility countries and 49 not-applicable countries. Each
selected country retains its actual facility, recipe, domestic-access source,
exact decimals and raw hashes; C02 values are not a country default. Not-applicable
selection stops before registration. This does not authorize another recipe,
operator rights, operational roads or retroactive changes to existing worlds.

All additions remain `UNREGISTERED_SOURCE_PROPOSAL`, migration approval
`NOT_GRANTED`, installation disabled and production **NOT_VERIFIED**. The policy
selects no final World SHA. A package requires an explicitly supplied clean
immutable World commit and observes that commit's bytes; source metadata tests do
not execute SQL, prove database upgrades, validate signatures or establish a
Node/Cloudflare/Supabase production binding. The original no-candidate-SHA mode
continues to represent only its historical six-proposal handoff.

The generalized utility custody retains the existing publisher signature and
adds `read_postwar_industry_water_grant_publication(text,text,text,text)` for
exact World/country/facility/RUN recovery. The old two-text-argument function is
retained solely as a fixed C02/OPEN-02-REFINED_FUEL wrapper. Both overloads remain
SECURITY DEFINER under `world_v2_industry_source_owner`, fixed `pg_catalog` search
path, PUBLIC EXECUTE revoked and EXECUTE only for the existing Industry publisher.
The function-name inventory therefore has one name with two exact signatures;
no additional role or membership is introduced. New grant publication recovers
through the scoped overload and binds the real schedule command. The fresh
source declaration uses `(world_id,schedule_command_id)` as the publication
primary key, replacing the old `(world_id,run_id)` label key. This records source
semantics only: it does not migrate an existing installed primary key or prove
same-RUN cross-country database behavior; that requires the separately tracked
actual SQL test. Source selection follows each registered refinery's actual
country, facility and POWER storage originals, preserving the old C02 wrapper
without treating it as a default for other countries.

## Complete opening inventory repair: 80 source proposals

The current explicit inventory is **80 proposals including one excluded Clock**,
**79 non-Clock**, plus the same 23 registered migration sources (103 inventoried
files, 102 excluding Clock). This is a review count, not an installation or an
operation-completion count. The retained older catalog/native packages remain
predecessor evidence.

`postwar-complete-opening-inventory-read-repair` follows the physical opening
reader/provenance, Trade current/automatic/paged source and current projection,
Goods inventory balance helper and existing source-revocation fence providers.
Its exact candidate SQL hash is
`aa47ebbae894c4c9f0dbaff22a18757962a294e5fa18fb0fcea802ae8454cb37`.
There are two new declared RPCs: the private complete-document selector is
EXEC-only to the existing Trade current owner; the complete-inventory publisher
is EXEC-only to the existing projection publisher. No roles, memberships, runtime
raw-seed SELECT, source adoption or World/FINAL mutation are created.

Thirteen existing functions are adapted through closed, exact predecessor and
successor body hashes. They retain their owners, OIDs and EXECUTE ACLs; they are
recorded separately from the two CREATE declarations. Read-only catalog output
includes all fifteen exact contracts and the actual predecessor/provider chain.
This source-specific metadata inspection does not execute its dynamic DO blocks
or enable a general dynamic-DDL or last-definition-wins registry. The repair
appends corrected derived inventory pages from the same admitted seed while
retaining old documents and history. Its controlled publisher still requires
actual source pins, held admission/head and revocation fences. Catalog generation
does not prove that corrected pages were published, that a live role was enrolled,
or that any trade/production operation ran. Production and business acceptance
remain NOT_RUN.

The Industry labour proposal also declares one fixed regional-source-capacity
repair RPC. Its exact two-text-argument signature retains the existing projection
owner and allows only the existing projection publisher group. It creates no
role or membership. The RPC restores a missing Industry origin-0 document from
the admitted stored source under the existing revocation fence; it does not
relax the generic H0 publisher, rewrite an existing document, or change World
events. The existing labour preparation signature retains its ACL while using
text JSON traversal before converting the selected employment subtree. Runtime
use of the repair requires the separately installed source-revocation-fence
proposal. Historical installations need the explicit function-only forward
receipt, preserving the original source receipts; regenerating this catalog
does not apply that update or authorize production execution.

## Employment creation licence supplement (source-only)

This independent update inventories 81 source proposals, one excluded Clock and
80 non-Clock proposals, plus the unchanged 23 registered sources (104 inventory
files). Earlier counts and receipts above remain historical evidence.

`postwar-social-employment-creation` follows the existing Social prefix scope
and Social/Finance custody. It declares one immutable forced-RLS, exact-World
licence table and three fixed ProjectionOwner definer functions. The controlled
prepare is EXEC-only for the existing ProjectionPublisher. The effect check is
private to the existing SocialSourceOwner and FinanceBudgetSourceOwner; the pool
lookup is private to FinanceBudgetSourceOwner. No new login, membership, online
raw SELECT or public EXECUTE is added by this catalog. The ordinary reader and
publisher do not gain either private effect/pool helper.

Nine existing Budget, Social, Finance, Industry and MATCH SQL files change only
function bodies; their contracts are unchanged. They record this supplement as
a creation-path runtime prerequisite. The two older Social foundations remain
before the supplement, avoiding a false circular install dependency. Existing
scope bytes, original licences and committed history are not rewritten.

Creation is not employment, attendance, completed work or wage payment. The
source-only package records observed SQL bytes and exact signatures/owners/ACLs;
it does not execute preparation, validate a host, prove a native CREATE chain,
register migrations, activate a Clock or grant production approval.

## Missing immutable opening read bases (independent source supplement)

This next source-only catalog adds `postwar-office-opening-read-base-repair`: 82
proposals, one excluded Clock, 81 non-Clock proposals and the unchanged 23
registered sources (105 inventory files). Its single six-text-argument RPC uses
the existing ProjectionOwner definer, fixed pg_catalog path and only existing
ProjectionPublisher EXECUTE. It declares no table, role, policy or membership.

It can recover missing origin-0 read bases from the same admitted stored seed
after H has advanced, with exact source pins and revocation fences; existing
exact bytes are idempotent while conflicts/revocations stop. Its hard dependencies
are the existing derived-read, Social prefix, Industry labour-current and source
fence proposals. Later provenance and complete-inventory repair calls remain
separate layers, not invented prerequisites of this RPC. The generic H0 gate is
unchanged, and recovery of opening data is not genuine current replay, a source
admission, economic execution or production permission. Current publication
still needs the actual Core/Node path at the observed global head.

## Trade reader alignment in the 96-proposal candidate

The earlier candidate SQL was pinned to
`aa47ebbae894c4c9f0dbaff22a18757962a294e5fa18fb0fcea802ae8454cb37`.
World `15d5a4e9` changed the direct and paged automatic Trade readers.
`e866e5c1` and `73c0cfd7` carried those guards through the repair. The
current candidate accepts only the corresponding SQL bytes at
`49b7f16773479470d4b34533613829c2c1815329e179c7f75e28b1d03f633c92`.
Only adaptations 10 and 12 change their predecessor and successor body
hashes. The other eleven body pairs and all thirteen role contracts stay
fixed. This source check conveys no installation or production approval.
