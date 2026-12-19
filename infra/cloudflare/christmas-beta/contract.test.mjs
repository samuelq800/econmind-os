// Deterministic clock + request-order checks of the Worker module, without Node Beta server or network.
import assert from "node:assert/strict";
import worker from "./worker.mjs";

const start = Date.parse("2026-12-19T00:00:00+08:00");
const end = Date.parse("2026-12-27T00:00:00+08:00");
const site = "https://econmind.group";
const member = "af75d6030c2a85b051539e8b1b83e9b37283bebc743f3eebde08c2f06a58835d.episode";
const tag = "bd0c1d97e4c306384314288bb45b62b4";
let response = "valid", observedHead = 0;
const headers = { Authorization: "Bearer local-fixture", Origin: site, "X-EconMind-Account": "fiction" };
const trace = [];
let now = start, expireAt = "", granted = true;
const originalFetch = globalThis.fetch;
const originalNow = Date.now;
const env = {
  ECONMIND_BETA_CHRISTMAS_ASSET_TAG: tag,
  ECONMIND_BETA_SITE_ORIGIN: site, ECONMIND_BETA_ENABLED: "true",
  ECONMIND_BETA_SUPABASE_ORIGIN: "https://authority.invalid", ECONMIND_BETA_SUPABASE_PUBLISHABLE_KEY: "illustration",
  ASSETS: { async fetch(req) {
    trace.push("asset");
    assert.equal(req.url, "https://assets.invalid/" + member);
    assert.equal(req.method, "HEAD"); observedHead++;
    assert.equal(req.redirect, "error");
    assert.deepEqual([...req.headers], []);
    if (expireAt === "asset") now = end;
    const metadata = { ETag: '"' + tag + '"' };
    if (response === "weak") metadata.ETag = "W/" + metadata.ETag;
    if (response === "wrong") metadata.ETag = '"wrong"';
    if (response === "missing") delete metadata.ETag;
    if (response === "short") metadata["Content-Length"] = "7";
    if (response === "marked-range") metadata["Content-Range"] = "bytes 0-0/15505680";
    if (response === "bound-length") metadata["Content-Length"] = "15505680";
    if (response === "throw") throw new Error("no binding");
    const head = new Response(response === "unexpected-body" ? "fixture" : null, {
      status: response === "redirect" ? 302 : 200, headers: metadata,
    });
    head.arrayBuffer = head.text = head.json = () => { throw Error("body read forbidden"); };
    return head;
  } },
};
const req = () => new Request(site + "/beta/christmas/check", { method: "POST", headers });
async function expect(status, order, bindings = env) {
  trace.length = 0;
  const result = await worker.fetch(req(), bindings);
  assert.equal(result.status, status);
  assert.equal(trace.join(" "), order);
  assert.equal(result.headers.has("X-EconMind-Episode"), status === 204);
  assert.equal((await result.arrayBuffer()).byteLength, 0);
}
try {
  Date.now = () => now;
  globalThis.fetch = async (url, op) => {
    const u = new URL(url);
    assert.equal(u.origin, "https://authority.invalid");
    assert.equal(op.redirect, "error");
    assert.equal(op.cache, "no-store");
    if (u.pathname === "/auth/v1/user") {
      trace.push("identity"); return Response.json({ id: "fiction", is_anonymous: false });
    }
    if (u.pathname === "/rest/v1/rpc/has_econmind_beta_access") {
      trace.push("grant"); return Response.json(granted);
    }
    assert.equal(u.pathname, "/rest/v1/rpc/get_memorial_mode");
    trace.push("memorial");
    if (expireAt === "auth") now = end;
    return Response.json(false);
  };
  now = start - 1; await expect(404, "");
  now = start; await expect(204, "identity grant memorial asset");
  now = end - 1; await expect(204, "identity grant memorial asset");
  now = end; await expect(404, "");
  now = start; expireAt = "auth"; await expect(404, "identity grant memorial");
  now = start; expireAt = "asset"; await expect(404, "identity grant memorial asset");
  now = start; expireAt = ""; granted = false; await expect(404, "identity grant");
  granted = true;
  for (const bad of ["http://authority.invalid", "https://authority.invalid/subpath", "https://authority.invalid/"])
    await expect(404, "", { ...env, ECONMIND_BETA_SUPABASE_ORIGIN: bad });
  for (const key of Object.keys(env)) await expect(404, "", { ...env, [key]: undefined });
  await expect(404, "", { ...env, ECONMIND_BETA_CHRISTMAS_ASSET_TAG: "not-a-tag" });
  const before = observedHead;
  for (response of ["valid", "bound-length"]) await expect(204, "identity grant memorial asset");
  assert.equal(observedHead - before, 2);
  for (response of ["weak","wrong","missing","short","marked-range","throw","redirect","unexpected-body"])
    await expect(404, "identity grant memorial asset");
  console.log("PASS clock=4 expiry-in-flight=2 revocation=1 invalid-origins=3 missing-bindings=6 bad-pin=1");
  console.log("PASS cold/hot metadata=2 HEAD with fresh auth, no caller headers or payload reads; rejected metadata/provider=8");
} finally {
  globalThis.fetch = originalFetch;
  Date.now = originalNow;
}
