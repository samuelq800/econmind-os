# Season 1 launch: panel administrator and machine checks (candidate)

The existing active `platform_admin` role in `/admin/world` replaces the
extra named-human sign-off for the panel decision. No new human role, second
operator, per-player approval, or credential issued to the browser is required.
The database, not the button, enforces the role and records the acting user and
the exact world, candidate digest and evidence run selected in the UI.

## Boundary

This PR is a candidate and is not a deploy or cutover. It records an operator
decision, not an admission permit or a clock transition. Existing tester,
entry, lobby, country and seat permissions are unchanged. The old offline
manifest and production release tooling are not changed by this PR. Do not
combine a player-entry open state, a test TLS PASS, or a database catalog
readback into a production-ready claim.

The machine-evidence row starts absent. It is not writable by players or site
administrators, even if they call the API directly. Only the existing
server-only service principal has narrowly scoped write access. The exact
trusted readiness job must supply an up-to-date report (current connecting
database, verified opening for the same World/candidate, actual runtime
authorization), with a digest of the retained report. A report expires after
ten minutes. A replacement report or candidate requires the latest state to be
displayed and confirmed; no recorded decision travels with a different report
or candidate. The operator and the service principal cannot write the audit
table directly.

## Remaining integration before treating this as a complete replacement

1. Bind the real production readback / candidate validator to the check
   publisher; do not seed a passing row manually. The unconfigured panel
   remains blocked.
2. Let the registered runtime consume the operator's decision only through its
   authenticated service boundary, and recheck current evidence, admission,
   execution registration, and lease before accepting any start request.
   A durable first-player receipt must precede clock activation.
3. Add deployment-specific integration tests for the above producer and
   consumer. Keep existing authoritative checks and cutover disabled pending
   explicit deployment approval. This change does not alter repository
   protections or sign any independent review.
