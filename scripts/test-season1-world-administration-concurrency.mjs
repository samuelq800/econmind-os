// Run after the World administration SQL fixture in a disposable local cluster.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const port = process.env.COUNTRY_TEST_PG_PORT ?? "5432";
assert.match(port, /^\d{4,5}$/u);
const psql = process.env.COUNTRY_TEST_PSQL ?? "psql";
const args = [
  "-XqAt",
  "-h",
  "127.0.0.1",
  "-p",
  port,
  "-U",
  "postgres",
  "-d",
  "season1_test",
  "-v",
  "ON_ERROR_STOP=1",
  "-c",
];
const query = async (statement) =>
  (await run(psql, [...args, statement])).stdout.trim().split("\n").at(-1);
const uid = (n) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
assert.equal(await query("select current_database()"), "season1_test");
assert.equal(
  await query(
    `select display_name from public.profiles where user_id='${uid(306)}'`,
  ),
  "Console player 306",
);
const actor = `set role authenticated; select set_config('request.jwt.claim.sub','${uid(301)}',false);`;
const batch = (user) =>
  `jsonb_build_array(jsonb_build_object('action','participant.set','user','${uid(user)}','value','registered'))`;
const prepare = async (user, id) =>
  JSON.parse(
    await query(
      `${actor} select public.apply_season1_world_administration(${batch(user)},'${uid(id)}')`,
    ),
  );
const commit = async (user, id, expected) =>
  JSON.parse(
    await query(
      `${actor} select public.apply_season1_world_administration(${batch(user)},'${uid(id)}','${expected}',false)`,
    ),
  );
const before = await Promise.all([prepare(306, 8101), prepare(307, 8102)]);
assert.ok(
  before.every((r) => r.ok && r.preview && /^[a-f0-9]{64}$/u.test(r.expected)),
);
assert.equal(before[0].expected, before[1].expected);
const race = await Promise.all([
  commit(306, 8101, before[0].expected),
  commit(307, 8102, before[1].expected),
]);
assert.equal(race.filter((r) => r.ok).length, 1);
assert.equal(race.find((r) => !r.ok).error, "PREVIEW_STALE");
const replay = await Promise.all([
  commit(306, 8101, before[0].expected),
  commit(307, 8102, before[1].expected),
]);
assert.equal(replay.filter((r) => r.ok && r.replayed).length, 1);
assert.equal(
  await query(
    "select count(*) from private.season1_world_admin_audit where batch_id in (" +
      `'${uid(8101)}','${uid(8102)}') and result='applied'`,
  ),
  "1",
);
console.log(
  "PASS: parallel confirmations serialize, stale plan is refused and retry creates no extra applied audit",
);
