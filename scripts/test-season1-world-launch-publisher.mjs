import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  migrationUrl,
  releaseWorldLaunch,
  VERSION,
} from "./publish-season1-world-launch.mjs";

const migration = readFileSync(migrationUrl, "utf8");

test("preview uses only the pinned migration and a read-only catalog call", async () => {
  let calls = 0;
  assert.equal(
    await releaseWorldLaunch({
      migration,
      apply: false,
      async request(query, readOnly) {
        calls++;
        assert.equal(readOnly, true);
        assert.match(
          query,
          /to_regprocedure\('public\.get_season1_world_launch_status\(\)'\)/,
        );
        return [{ state: "pending" }];
      },
    }),
    "pending",
  );
  assert.equal(calls, 1);
});

test("apply performs one atomic migration plus ledger entry and catalog readback", async () => {
  const calls = [];
  assert.equal(
    await releaseWorldLaunch({
      migration,
      apply: true,
      async request(query, readOnly) {
        calls.push(readOnly);
        if (readOnly)
          return [{ state: calls.length === 1 ? "pending" : "installed" }];
        assert.match(query, /begin;\nset local lock_timeout/);
        assert.match(
          query,
          /insert into supabase_migrations\.schema_migrations\(version,name,statements\)/,
        );
        assert.match(query, new RegExp(VERSION));
        assert.match(query, /end \$world_launch\$;\ncommit;$/);
        assert.doesNotMatch(
          query,
          /world_preseason_|set_season1_world_entry_control|clock_activation/,
        );
      },
    }),
    "published",
  );
  assert.deepEqual(calls, [true, false, true]);
});

test("drift, missing prerequisites, and edited source never write", async () => {
  for (const state of ["drift", "predecessor-missing"]) {
    await assert.rejects(
      releaseWorldLaunch({
        migration,
        apply: true,
        async request(_query, readOnly) {
          assert.equal(readOnly, true);
          return [{ state }];
        },
      }),
      /WORLD_LAUNCH_CATALOG/,
    );
  }
  await assert.rejects(
    releaseWorldLaunch({
      migration: migration + "-- changed\n",
      apply: true,
      async request() {
        assert.fail("tampering must stop before reaching the database");
      },
    }),
    /WORLD_LAUNCH_SOURCE_MISMATCH/,
  );
});
