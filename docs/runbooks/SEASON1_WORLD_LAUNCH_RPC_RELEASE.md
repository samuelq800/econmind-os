# Season 1 World launch API publication

This release installs only the additive API and two evidence tables from
`20261204050000_season1_world_launch_decision.sql`. It does not write Team
Lobby data, change entry controls, publish a readiness report, open World,
start the clock, or allocate a staging project.

Run **Deploy · Supabase backend** on `main` with **world_launch=check**.
Keep country registration off and all bulk, Edge Functions and Auth options
unchecked. This reads the project catalog and returns `pending`,
`already-installed`, or a blocking error. Do not run a broad DB push or
repair historical records to release this API.

After review and authorization for this exact migration, use
**world_launch=apply** and enter **20261204050000**, leaving every unrelated
option off. The workflow verifies the pinned SQL, applies it with one ledger
entry in a single transaction, and verifies the catalog and role permissions.
On an uncertain write outcome, run **check** first. Do not rerun a write or
repair the ledger to make the job green.

After publication, verify the authorized World admin panel can read the
status. With no machine report it should say there is no readiness report.
This is not authorization to open entry or start the simulation.
