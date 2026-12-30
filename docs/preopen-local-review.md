# Local PREOPEN regression checkpoints

Use the repository's Node 24 toolchain in a local checkout. No server, account, database service or release workflow is required. These commands run only the named local test suites.

```sh
node scripts/preopen-recovery/review-checkpoints.mjs --new
node scripts/preopen-recovery/review-checkpoints.mjs --resume <directory-from-first-line>
```

The first command creates a private temporary directory. Keep it to resume on this machine. An interrupted process leaves at most three completed rows in its SQLite file. Clearing the temporary directory or moving to a fresh runner requires a new review.

- The worker runs the bounded child, local reader and resident observation tests sequentially. A failed stage stops the run. No subsequent result is recorded for it.
- An exclusive lock serializes processes sharing the directory. On exit SQLite releases the lock and rolls back incomplete writes.
- A local hit requires a matching tool, runtime, tests and source fingerprint. The runner rechecks source hashes before reporting completion. If a new dependency enters a suite, include it in the stage input list.
- A saved row is a performance hint for local tests. It cannot certify production readiness, skip independent CI, authorize a change, or resume a live write. Each live control and business readback must be fresh. No ticket, identity, database response, or service data is stored here.
