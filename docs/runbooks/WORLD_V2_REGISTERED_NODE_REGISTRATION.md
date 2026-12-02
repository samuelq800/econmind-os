# World V2 Registered Node registration release candidate

The companion release chain owns database publication. This candidate inventories the SQL required for opening admission, actor and seat registration, execution registration, and their prerequisite role groups. It reads the existing pinned proposal policy and leaves the production publication workflow disabled for this scope until an approved release registers it.

Run the inventory from the companion repository with an exact clean World checkout at `4831f00cb0006141f19d28a1e8b51dd0dbabbefd`. On Windows, use a checkout that preserves the Git artifact bytes with `core.autocrlf=false`.

```sh
node scripts/world-v2-registered-node-registration-candidate.mjs /path/to/world /path/to/new-review.json
```

The review manifest includes the exact `0001`–`0023` baseline, ordered proposal dependencies, source artifact hashes, relations and `NOLOGIN` groups. It does not require credentials or a network connection. Use the production read-only release evidence to compare the target baseline before submitting a publication request.

## Isolated installation evidence

On an isolated PostgreSQL 16 instance, the 23 baseline artifacts and the eight selected proposal artifacts created the 17 expected registration relations and 14 restricted `NOLOGIN` roles. `anon`, `authenticated`, and `service_role` had no execute privilege on the four checked publication and registration functions. The designated admission release group had the execution-registration grant. All registration and World state tables remained empty. The rehearsal container was removed.

Candidate manifest fingerprint `b8a724f8938bdc89e721c330dde646a6f49b5333fcaee16344af1b31a585d2a9`.

## Production inputs

The target readback ends at `0022`. The existing `0023` publication and the registration artifacts require their respective approvals in the companion release chain. The release still needs an independently issued signed opening permit for the exact adopted seed and source bundle, scoped actor and seat originals, and a reviewed execution registration. Dedicated runtime logins and their precise grants belong to that release. Bind their connections in Cloudflare secret storage, outside the manifest and the image.
