// Follow the existing my-team regression in the same disposable PG17 service.
// Exercise the shipped application and leave RPCs. Never add members directly.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { setTimeout as pause } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const args = [
  "-X",
  "-w",
  "-qAt",
  "-v",
  "ON_ERROR_STOP=1",
  "-h",
  "127.0.0.1",
  "-p",
  "5432",
  "-U",
  "postgres",
  "-d",
  "season1_test",
];
const uid = (n) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
function uuid(value) {
  assert.match(value, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u);
  return value;
}
function begin(player) {
  return (
    "begin; set local statement_timeout='18s'; set local lock_timeout='12s'; set local idle_in_transaction_session_timeout='25s'; set local role authenticated; set local \"request.jwt.claim.sub\"='" +
    uid(player) +
    "';"
  );
}
const submit = (team) =>
  "select public.world_preseason_apply_to_team('" + uuid(team) + "');";
const tx = (player, sql) => begin(player) + sql + "commit;";
const readTeam = (player) =>
  tx(player, "select public.get_world_preseason_my_team();");
const roster = [1, 2, 3, 4, 5].map(uid);
const readState = (team) =>
  "select json_build_object('captain', t.captain_user_id,'capacity',t.capacity,'recruiting',t.recruiting," +
  "'members',(select json_agg(m.user_id order by m.user_id) from public.world_preseason_team_members m where m.team_id=t.id)," +
  "'applications',(select json_agg(json_build_array(a.id,a.applicant_user_id,a.status) order by a.id) from public.world_preseason_team_applications a where a.team_id=t.id)) " +
  "from public.world_preseason_teams t where t.id='" +
  uuid(team) +
  "';";

function assertCapacity(data, members) {
  assert.equal(data.captain, uid(1));
  assert.equal(data.capacity, 6);
  assert.equal(data.recruiting, members.length < 6);
  assert.deepEqual(data.members, members);
  assert.ok(Array.isArray(data.applications));
}
function refused(result) {
  assert.equal(
    result.status,
    3,
    "The losing application must stop at the expected SQL error",
  );
  assert.match(
    result.stderr,
    /ERROR:\s+This team is (?:not recruiting|full)(?:\r?\n|$)/u,
  );
}

// The serial in-memory companion can reuse the roster assertions but cannot
// substitute for the actual two-backend lock observation below.
export async function exerciseSeats({ query, reject, race }) {
  assert.equal(await query("select current_database();"), "season1_test");
  assert.equal(
    await query(
      "select count(*) from public.profiles where (user_id,display_name) in (('" +
        uid(1) +
        "','Player 1'),('" +
        uid(6) +
        "','Player 6'),('" +
        uid(9) +
        "','Player 9')) and account_status='active';",
    ),
    "3",
  );
  const team = uuid(JSON.parse(await query(readTeam(1))).team.id);
  const state = async () => JSON.parse(await query(readState(team)));
  const input = await state();
  assertCapacity(input, [...roster, uid(6)]);
  // Players 6 and 9 were both accepted in the original fixture. Reverse the
  // order in the second round to exclude an ineligible player as an explanation.
  for (const [incumbent, winner] of [
    [6, 9],
    [9, 6],
  ]) {
    await query(
      tx(
        incumbent,
        "select public.world_preseason_leave_team('" + team + "');",
      ),
    );
    const before = await state();
    assertCapacity(before, roster);
    for (const player of [6, 9])
      assert.equal(JSON.parse(await query(readTeam(player))).team, null);
    const application = uuid(
      await race(begin(winner), begin(incumbent), submit(team)),
    );
    const after = await state();
    assertCapacity(after, [...roster, uid(winner)]);
    assert.equal(after.applications.length, before.applications.length + 1);
    assert.deepEqual(
      after.applications.filter(([id]) => id !== application),
      before.applications,
    );
    assert.deepEqual(
      after.applications.find(([id]) => id === application),
      [application, uid(winner), "accepted"],
    );
    assert.equal(await query(tx(winner, submit(team))), application);
    await reject(tx(incumbent, submit(team)));
    assert.deepEqual(await state(), after);
    const visible = JSON.parse(await query(readTeam(winner)));
    assert.equal(visible.team.id, team);
    assert.equal(visible.members.length, 6);
    assert.equal(JSON.parse(await query(readTeam(incumbent))).team, null);
  }
  assert.deepEqual((await state()).members, input.members);
}

function one(sql) {
  const r = spawnSync("psql", [...args, "-f", "-"], {
    encoding: "utf8",
    input: sql + "\n",
    timeout: 15000,
  });
  if (r.error) throw r.error;
  return r;
}
function session() {
  const child = spawn("psql", [...args, "-f", "-"], { timeout: 35000 });
  const tail = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-3000);
  });
  const done = once(child, "close").then(([status]) => ({ status, stderr }));
  return {
    async read(sql) {
      child.stdin.write(sql + "\n");
      const line = await tail.next();
      assert.equal(
        line.done,
        false,
        "Unexpected end of disposable psql session",
      );
      return line.value;
    },
    finish(sql) {
      child.stdin.end(sql + "\n");
      return done;
    },
    async close() {
      if (!child.stdin.writableEnded) child.stdin.end();
      await done;
    },
  };
}

async function race(first, second, apply) {
  const a = session(),
    b = session();
  try {
    const ids = await Promise.all([
      a.read(first + "select pg_backend_pid();"),
      b.read(second + "select pg_backend_pid();"),
    ]);
    for (const id of ids) assert.match(id, /^[1-9][0-9]*$/u);
    assert.notEqual(ids[0], ids[1]);
    const accepted = uuid(await a.read(apply));
    const waiting = b.finish(apply + "commit;");
    // A holds its successful application open until PostgreSQL reports that
    // A itself is blocking B. Serial scheduling does not satisfy this test.
    const deadline = performance.now() + 8000;
    for (;;) {
      const blocked = await a.read(
        "select pg_backend_pid()=any(pg_blocking_pids(" + ids[1] + "));",
      );
      if (blocked === "t") break;
      assert.equal(blocked, "f");
      assert.ok(
        performance.now() < deadline,
        "No overlapping final-seat application was observed",
      );
      await pause(25);
    }
    assert.equal((await a.finish("commit;")).status, 0);
    refused(await waiting);
    return accepted;
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.GITHUB_JOB, "season1-database");
  const server = one(
    "select current_setting('server_version_num')::int / 10000;",
  );
  assert.equal(server.status, 0);
  assert.equal(
    server.stdout.trim(),
    "17",
    "Expected the disposable PostgreSQL 17 job",
  );
  await exerciseSeats({
    query(sql) {
      const r = one(sql);
      assert.equal(r.status, 0, "Unexpected fixture query error");
      return r.stdout.trim();
    },
    reject(sql) {
      refused(one(sql));
    },
    race,
  });
  console.log(
    "PASS: PG17, two overlapping final-seat applications, both orders, replay and roster readback",
  );
}
