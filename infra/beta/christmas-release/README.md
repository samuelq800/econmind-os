# Christmas Wishes | private Beta release

Start with OS main. Use the reviewed [Christmas animation input](https://github.com/samuelq800/econmind-os/commit/12847a94468b446c0e74c93c008f848ecee9866e) only for the paths in inputs.json. The source patch adds the golden TV guide, local camera lifecycle, named wishes, local storage and a React shell. It removes the shared feed. The original road, renders, hand detector, motion and music remain in place. No Christmas schema or database change is required. Never put a built episode, models, file path or credentials in the public site.

## Independent build

Prepare a clean local checkout or extracted tree of that exact input under ORIGINAL. Use Python 3.12+, Node 24.22.1, the OS frozen pnpm installation, and the official three 0.160.0 npm archive under THREE_TGZ. Set PRIVATE_OUTPUT to a fresh absolute filename outside any site or repo. Run these from the OS source root.

    python3 infra/beta/christmas-release/assemble.py --original "$ORIGINAL" --three "$THREE_TGZ" --modules "$PWD/node_modules" --output "$PRIVATE_OUTPUT"
    ECONMIND_TEST_ONLY_CHRISTMAS_FILE="$PRIVATE_OUTPUT" node --test infra/beta/*.test.mjs

The script checks the pinned Git blob IDs, lengths and npm archive digest before loading those inputs. It works outside the site, never installs packages and refuses to replace an existing file. Require 15,505,680 bytes and SHA-256 af75d6030c2a85b051539e8b1b83e9b37283bebc743f3eebde08c2f06a58835d. The mounted test requires those real bytes. Without that private file Node marks the mounted case skipped.

## Release order

1. The service owner mounts that file read-only at an absolute path specified by ECONMIND_BETA_CHRISTMAS_FILE on the existing Beta server. Keep the approved HTTPS site origin, Supabase origin, publishable key, local bind and enabled setting. Use no service key. Missing or invalid inputs keep the experience unavailable.
2. The operator must route only same-origin POST requests for /beta/christmas and /beta/christmas/check to the protected service, preserving Origin, Authorization and X-EconMind-Account. Disable cache, transformations, redirects and credential logging. Never expose a static download. The service checks the requesting user, the current Beta grant, the memorial flag and the Beijing time window on both requests. The client verifies delivery size and digest and checks the grant again before display. The public site must allow a same-origin frame and camera. The embedded document limits scripts to its exact hash, blob modules and WASM. External requests are blocked by its CSP.
3. After review and route verification, enable NEXT_PUBLIC_ECONMIND_BETA_CHRISTMAS=true at build time for the static site. An absent value is off. Leave the unrelated development-only proxy and other Beta routes alone. A client flag alone never grants access. Test a real eligible account with the existing Beta edition switch on and off, an ordinary account, a guest, an account switch and revocation. Check the complete home page, permission notice, camera stop, the Utah road, and the absence of shared wish calls. Check the actual response headers on the final host.
4. To disable, remove the private file binding and restart the Beta process. Confirm both routes deny access, then disable the build flag and restore the previous static build. Active visible views check every 30 seconds and on visibility changes. An offline download cannot be remotely recalled. Signing out or switching editions removes the frame. The Beijing end time is 2026-12-27 00:00.

Device-local wishes are partitioned by account for display convenience. This does not encrypt browser storage. Anyone controlling the device may inspect it. The application never records or uploads camera frames.
