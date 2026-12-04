# Season 1: read-only panel decision handoff

The production launch panel records an administrator decision; it does not
operate the clock. This migration adds the service-only, read-only
`read_season1_world_launch_decision_for_runtime` RPC. It does not replace the
existing decision RPC, change a player's access, or expose any write to the
runtime consumer.

The caller must supply the exact World, candidate SHA-256, evidence SHA-256,
server-stamped check timestamp and expected administrator ID. Obtain the
expected administrator ID from trusted release configuration tied to the
actual Season 1 delegation, never from a browser, panel response or generated
default. The candidate and evidence bindings must come from the trusted
registered-node report. The function returns the matching decision and its
server-derived expiry without returning an administrator identifier. Null,
an RPC failure, an invalid response, or expiry all mean HOLD.

The service must fetch this decision immediately before acting. This result is
not a signed production permit, a durable consumption marker, a player
receipt, or an activation receipt. A registered runtime must still check the
formal opening admission, current execution registration and writer lease,
and the approved first-player/clock ordering, with idempotent durable
activation. The existing panel must not display an active clock based on this
RPC alone. No production migration or activation is part of this change.
