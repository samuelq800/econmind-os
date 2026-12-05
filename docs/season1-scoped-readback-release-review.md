# Season 1 scoped readback release review

Production authority remains **HOLD**. This change adds a secret-free review
mode to the existing World V2 Registered Node schema workflow. It adds no
production apply mode or GitHub Environment reference. Its review job uses
a separate concurrency group and cannot start the existing release job.

## Fixed review object

| Field                         | Value                                                              |
| ----------------------------- | ------------------------------------------------------------------ |
| OS review base                | `e9113edee2c0a7f1b5bcd34d783acee61242ae7d`                         |
| World source                  | `562690d87f56526c85c471c65ce7cb6b117c7d63`                         |
| Project and database          | `vimksjrhaxdpnkvgsavz` / `postgres`                                |
| Direct TLS host               | `db.vimksjrhaxdpnkvgsavz.supabase.co`                              |
| Existing audit login required | `world_v2_season1_audit_login`                                     |
| Forward SQL SHA-256           | `09be6f0ff3d3858e11d2245bd4b42cb004c4aa0f44efecc976616157c88dd24c` |
| Rollback SQL SHA-256          | `2b2cf99fcab8d319057aee814c0b3432fe4650435e11cc3fead572efc89a8bdb` |

The exact World SQL files are vendored under
`scripts/season1-scoped-readback-review/`, outside the auto-migration tree.
The dry run checks both hashes and prints the World, seed and fingerprint.
It opens no database connection. The renderer is a library for review and
the isolated test. It has no production transport or apply CLI.

The catalog check expects the registered 23-migration ledger, the exact
RLS/FORCE RLS posture and original policy owners on the two protected tables,
and a distinct pre-enrolled audit login with no World table access or role
membership. The owner-managed original catalog digest seals World-schema
ACLs, relevant table/column ACLs, pre-existing policies and the release ledger.
Each rendered transaction holds the registration lock, verifies that exact
baseline and starting state, applies the pinned SQL, and checks the resulting
catalog before commit. Installed verification checks the function body,
owner, call boundary, scoped policies and metadata column grants. The exact
rollback removes only the interface objects and restores the approved catalog.

Separate verification binds the independent audit login to the selected
direct TLS target. Only a full, scoped `OBSERVED` response counts as a working
readback. Missing/filtered state or an unknown response requires HOLD and
independent diagnosis. A connection error does not authorize an automatic
retry or rollback. An observed seed conflict or advanced head is genuine
readback evidence and does not authorize a World transition.

## Run the review

Locally:

```sh
node scripts/review-world-v2-season1-scoped-readback.mjs --dry-run
WORLD_SEED_READBACK_FIXTURE_ROOT=/path/to/world-checkout \
  node --test scripts/test-world-v2-season1-scoped-readback-review.mjs
```

The test reads only fixtures at the fixed World registration revision
`4831f00cb0006141f19d28a1e8b51dd0dbabbefd`. It installs and removes the
readback in a network-isolated PostgreSQL 17 container. It tests altered
pins, missing login, unknown original catalog, FORCE RLS drift, exact
installation, independent audit, out-of-scope access and rollback. Seed
and admission rows remain empty.

Local verification passed both tests with Node `24.22.1` and disposable
PostgreSQL `17.12`. The original catalog digest matched after rollback.

After the reviewed patch is applied to a non-deploy OS branch made available
in GitHub, dispatch the existing workflow to run only the secret-free check:

```sh
gh workflow run release-world-v2-registered-node-schema.yml \
  --repo samuelq800/econmind-os \
  --ref codex/season1-scoped-readback-release-review \
  -f confirmation=REVIEW_WORLD_V2_SEASON1_SCOPED_READBACK
```

Collect the `season1-scoped-readback-release-review` artifact and review its
exact OS run SHA, plan and isolated test log. This dispatch returns no
production readback or approval.

## Protected promotion evidence

The 2026-12-05 repository readback showed only Environment `github-pages`,
whose protection rule was `branch_policy`. GET for Environment
`supabase-production` returned 404. The existing `supabase-production` group
serializes jobs. It provides no reviewer gate.

The proposed exact production Environment name is **`supabase-production`**,
in `samuelq800/econmind-os`. Before adding an apply job or merging this
candidate as a production path, the repository owner must verify the actual
approved Environment and account binding through the existing release
governance. A job referencing a missing Environment can create an
unprotected one, so this patch leaves the Environment untouched.

Record all of the following in the formal release review:

1. **Environment protection.** Read the actual Environment ID, permitted
   deploy branch or workflow revision, required reviewer IDs and review
   restrictions, and administrator bypass setting. Confirm that a real
   independent review is required and that the reviewed revision is the only
   applicable source for this release. If the repository cannot supply that
   protection, keep publication blocked.
2. **Actual identities and target.** Confirm the enrolled installer and
   separate audit login against the exact project and database. Capture the
   existing login's grants, lack of elevated or inherited privileges, and
   compatible installer ownership/rollback authority. Use only the current
   protected credential bindings. A claimed role or ordinary repository
   access does not establish the production binding.
3. **Run-specific approval.** Bind the approved OS SHA, environment ID,
   operation, both SQL hashes, reviewed baseline catalog digest, enrolled
   reader and target to the exact protected run ID and attempt. Retrieve the
   applicable approval for that Environment from the GitHub run review
   history. Confirm the reviewer ID is authorized and the recorded decision
   meets the protection rules. A dispatch input, lock value, or chat
   instruction cannot provide that evidence.
4. **Post-action evidence.** For install, require exact catalog readback and a
   separate scoped audit-login receipt. For rollback, require the exact
   original catalog and confirmation the candidate readback is gone while
   the independently enrolled login remains. Keep unknown outcomes on HOLD.

[Repository Environments](https://github.com/samuelq800/econmind-os/settings/environments)
· [Existing registered-node workflow](https://github.com/samuelq800/econmind-os/actions/workflows/release-world-v2-registered-node-schema.yml)
· [GitHub Environment protection](https://docs.github.com/en/actions/deployment/targeting-different-environments/using-environments-for-deployment)
· [GitHub run review history](https://docs.github.com/en/rest/actions/workflow-runs#get-the-review-history-for-a-workflow-run)

This handoff covers only the scoped readback interface. It carries no
authority for seed import, admission, player access or Clock changes.
