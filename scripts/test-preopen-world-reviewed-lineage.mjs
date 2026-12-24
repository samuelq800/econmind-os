import assert from "node:assert/strict";
import {
  assertFixedPreopenWorldLineage,
  fixedAggregateHead,
} from "./preopen-world-reviewed-lineage.mjs";
import { worldGet as queryGet } from "./preopen-query-native-release.mjs";
import { worldGet as loginGet } from "./preopen-login-native-release.mjs";
const repo = "/repos/samuelq800/econmind-os-world-simulation";
const heads = [
  "3c217d07e7a756212059080e96b2fd43bd6a0393",
  "134b9b36814061be4d9441c9310aef0213b9fba0",
  "d7e61c1b9fe17aad8c86f7d1ba4a2d130cc5836b",
];
const main = "a".repeat(40),
  merge = "b".repeat(40);
const prs = [285, 293, 298].map((number, i) => ({
  number,
  head: { sha: heads[i] },
  base: { ref: "stack" },
  merged: false,
}));
let aggregate = {
  number: 313,
  head: { sha: fixedAggregateHead },
  base: { ref: "main" },
  merged: true,
  draft: false,
  merge_commit_sha: merge,
  user: { id: 1 },
};
const approval = {
  id: 8,
  state: "APPROVED",
  commit_id: fixedAggregateHead,
  user: { id: 2, login: "samuelq800" },
  author_association: "OWNER",
};
let reviews = [approval],
  broken = null,
  calls = [];
const read = async (route) => {
  calls.push(route);
  if (route === repo + "/pulls/313") return aggregate;
  if (route === repo + "/pulls/313/reviews") return reviews;
  if (route.startsWith(repo + "/compare/"))
    return route === broken
      ? { status: "diverged", behind_by: 1 }
      : { status: "ahead", behind_by: 0 };
  throw Error("unexpected route");
};
const call = (mode = "login", p = prs) =>
  assertFixedPreopenWorldLineage({
    mode,
    read,
    worldCommit: main,
    prs: mode === "query" ? p.slice(0, 2) : p,
  });
assert.equal(await call(), "FIXED_CUMULATIVE_MAIN_MERGE");
assert.ok(
  calls.includes(repo + "/compare/" + heads[2] + "..." + fixedAggregateHead),
);
assert.ok(
  calls.includes(repo + "/compare/" + fixedAggregateHead + "..." + merge),
);
calls = [];
assert.equal(await call("query"), "FIXED_CUMULATIVE_MAIN_MERGE");
assert.ok(!calls.some((x) => x.includes(heads[2])));
calls = [];
const separate = prs.map((p, i) => ({
  ...p,
  merged: true,
  base: { ref: "main" },
  merge_commit_sha: String(i + 1).repeat(40),
}));
assert.equal(await call("login", separate), "INDIVIDUAL_MAIN_MERGES");
assert.equal(calls.length, 3);
assert.ok(calls.every((x) => x.includes("/compare/")));
for (const change of [
  { head: { sha: "f".repeat(40) } },
  { merged: false },
  { draft: true },
  { base: { ref: "stack" } },
  { number: 314 },
]) {
  const saved = aggregate;
  aggregate = { ...saved, ...change };
  await assert.rejects(call(), /EXACT_AGGREGATE_MAIN_MERGE/);
  aggregate = saved;
}
for (const bad of [
  [],
  [{ ...approval, commit_id: "f".repeat(40) }],
  [{ ...approval, user: { id: 1, login: "Lagesan" } }],
  [{ ...approval, user: { id: 3, login: "third" } }],
  [{ ...approval, author_association: "NONE" }],
  [approval, { ...approval, id: 9, state: "CHANGES_REQUESTED" }],
]) {
  reviews = bad;
  await assert.rejects(call(), /AGGREGATE_EXACT_NONAUTHOR_APPROVAL/);
}
reviews = [approval];
for (const a of [heads[0], heads[1], heads[2], fixedAggregateHead, merge]) {
  const b =
    a === fixedAggregateHead ? merge : a === merge ? main : fixedAggregateHead;
  broken = repo + "/compare/" + a + "..." + b;
  await assert.rejects(call(), /ANCESTRY/);
}
broken = null;
await assert.rejects(
  call("login", [
    { ...prs[0], head: { sha: "f".repeat(40) } },
    ...prs.slice(1),
  ]),
  /EXACT_WORLD_HEADS/,
);
for (const get of [queryGet, loginGet]) {
  const response = await get(
    repo + "/pulls/313/reviews",
    "fixture",
    async (url, opt) => {
      assert.equal(url, "https://api.github.com" + repo + "/pulls/313/reviews");
      assert.equal(opt.method, "GET");
      return { ok: true, json: async () => [approval] };
    },
  );
  assert.deepEqual(response, [approval]);
  await assert.rejects(
    get(repo + "/pulls/314/reviews", "fixture", () => {}),
    /WORLD_ROUTE/,
  );
}
console.log("PREOPEN_FIXED_INDIVIDUAL_OR_EXACT_CUMULATIVE_MAIN_LINEAGE_PASS");
