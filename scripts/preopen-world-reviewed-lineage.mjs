/** Fixed per-PR or cumulative World proof; a review/merge of arbitrary
 * sources is not sufficient. No production access or release side effect. */
const world = "/repos/samuelq800/econmind-os-world-simulation";
const heads = Object.freeze({
  285: "3c217d07e7a756212059080e96b2fd43bd6a0393",
  293: "134b9b36814061be4d9441c9310aef0213b9fba0",
  298: "d7e61c1b9fe17aad8c86f7d1ba4a2d130cc5836b",
});
export const fixedAggregateHead = "9313b9482f8848f6bf7bc39a842a3f73cf64741e";
const hash = /^[a-f0-9]{40}$/u;
function need(ok, code) {
  if (!ok) throw Error("NATIVE_PREOPEN_WORLD_LINEAGE_" + code);
}
function merged(p) {
  return (
    p?.merged === true &&
    p.base?.ref === "main" &&
    hash.test(p.merge_commit_sha ?? "")
  );
}
async function ancestor(read, a, b) {
  need(hash.test(a) && hash.test(b), "COMPARE_SHA");
  const c = await read(world + "/compare/" + a + "..." + b);
  need(
    c?.behind_by === 0 && ["ahead", "identical"].includes(c.status),
    "ANCESTRY",
  );
}
/** In aggregate mode the exact original PR heads must still be preserved. The
 * fixed #313 must actually be merged into main (not a draft or stack merge),
 * have an effective non-author approval from one of the two operators on its
 * exact head, and be an ancestor of current main. A squash/rebase that loses
 * the exact source ancestry is refused. Individual merge path unchanged. */
export async function assertFixedPreopenWorldLineage({
  mode,
  read,
  worldCommit,
  prs,
}) {
  need(mode === "query" || mode === "login", "MODE");
  const ids = mode === "query" ? [285, 293] : [285, 293, 298];
  need(
    hash.test(worldCommit) && Array.isArray(prs) && prs.length === ids.length,
    "SCOPE",
  );
  for (const [i, n] of ids.entries()) {
    need(
      prs[i]?.number === n && prs[i].head?.sha === heads[n],
      "EXACT_WORLD_HEADS",
    );
  }
  if (prs.every(merged)) {
    for (const p of prs) await ancestor(read, p.merge_commit_sha, worldCommit);
    return "INDIVIDUAL_MAIN_MERGES";
  }
  const p = await read(world + "/pulls/313");
  need(
    p?.number === 313 &&
      p.head?.sha === fixedAggregateHead &&
      p.draft === false &&
      merged(p),
    "EXACT_AGGREGATE_MAIN_MERGE",
  );
  need(Number.isSafeInteger(p.user?.id) && p.user.id > 0, "AGGREGATE_AUTHOR");
  const reviews = await read(world + "/pulls/313/reviews");
  need(
    Array.isArray(reviews) && reviews.length < 30,
    "REVIEWS_COMPLETE_BOUNDED",
  );
  const operators = new Set(["lagesan", "samuelq800"]);
  const latest = new Map();
  for (const r of reviews) {
    if (
      !Number.isSafeInteger(r?.id) ||
      !Number.isSafeInteger(r.user?.id) ||
      !operators.has(String(r.user?.login ?? "").toLowerCase()) ||
      r.user.id === p.user.id ||
      !["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(r.state)
    )
      continue;
    const prior = latest.get(r.user.id);
    if (!prior || r.id > prior.id) latest.set(r.user.id, r);
  }
  need(
    [...latest.values()].some(
      (r) =>
        r.state === "APPROVED" &&
        r.commit_id === fixedAggregateHead &&
        ["OWNER", "COLLABORATOR", "MEMBER"].includes(r.author_association),
    ),
    "AGGREGATE_EXACT_NONAUTHOR_APPROVAL",
  );
  for (const n of ids) await ancestor(read, heads[n], fixedAggregateHead);
  await ancestor(read, fixedAggregateHead, p.merge_commit_sha);
  await ancestor(read, p.merge_commit_sha, worldCommit);
  return "FIXED_CUMULATIVE_MAIN_MERGE";
}
