import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { episodeSha256, inChristmasWindow, readChristmasEpisode } from "./christmas.mjs";
import { createBetaServer } from "./server.mjs";

const first = Date.parse("2026-12-18T16:00:00Z");
const last = Date.parse("2026-12-26T16:00:00Z");
const origin = "https://example.invalid";
const releaseFile = process.env.ECONMIND_TEST_ONLY_CHRISTMAS_FILE;

async function harness(t, file, enabled = true) {
  const state = { time: first, member: true, memorial: false, fail: false, late: false, calls: [] };
  async function authority(url, opts) {
    assert.equal(opts.cache, "no-store");
    assert.equal(opts.redirect, "error");
    const account = opts.headers.Authorization.slice(7);
    state.calls.push(new URL(url).pathname);
    if (url.endsWith("/auth/v1/user")) {
      if (account === "invalid") return new Response(null, { status: 401 });
      return Response.json({ id: account, is_anonymous: account === "anonymous" });
    }
    assert.equal(opts.method, "POST");
    assert.equal(opts.body, "{}");
    if (url.endsWith("/rpc/has_econmind_beta_access")) {
      if (state.fail) throw new Error("offline");
      return Response.json(account === "approved" && state.member);
    }
    assert.ok(url.endsWith("/rpc/get_memorial_mode"));
    if (state.late) state.time = last;
    return Response.json(state.memorial);
  }
  const server = createBetaServer({
    enabled, siteOrigin: origin, supabaseOrigin: "https://auth.invalid",
    supabaseKey: "synthetic", fetcher: authority, now: () => state.time, christmasFile: file,
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  async function request({ path = "", method = "POST", account = "approved", id = account, from = origin } = {}) {
    const headers = { Origin: from, "X-EconMind-Account": id };
    if (account) headers.Authorization = "Bearer " + account;
    const res = await fetch(base + "/beta/christmas" + path, { method, headers });
    assert.match(res.headers.get("cache-control"), /private, no-store/);
    assert.equal(res.headers.get("vary"), "*");
    assert.equal(res.headers.get("content-security-policy"), "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    assert.equal(res.headers.get("permissions-policy"), "camera=(), microphone=()");
    assert.equal(res.headers.get("set-cookie"), null);
    return res;
  }
  async function denied(input) {
    const response = await request(input);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("x-econmind-episode"), null);
    assert.equal((await response.arrayBuffer()).byteLength, 0);
  }
  return { state, request, denied };
}

test("Beijing boundary inclusive at start, exclusive at end", () => {
  assert.deepEqual([first - 1, first, last - 1, last].map(inChristmasWindow), [false, true, true, false]);
});

test("missing, relative or mismatched file and disabled service never expose an episode", async t => {
  assert.equal(readChristmasEpisode("relative.episode"), null);
  for (const [file, enabled] of [[undefined, true], [fileURLToPath(import.meta.url), true], [releaseFile, false]]) {
    const h = await harness(t, file, enabled);
    await h.denied();
    assert.equal(h.state.calls.length, 0);
  }
});

test("protected release needs a fresh caller-bound grant, live memorial result and matching bytes",
  { skip: !releaseFile && "No private episode mounted for integration" }, async t => {
    const { state, denied, request } = await harness(t, releaseFile);
    for (const input of [
      { method: "GET" }, { method: "HEAD" }, { from: "https://other.invalid" }, { path: "?beta=1" },
      { path: "/index.html" }, { account: "" }, { id: "" }, { account: "anonymous" },
      { account: "ordinary" }, { account: "ordinary-admin" }, { account: "invalid" }, { id: "other" },
      { account: "ordinary", path: "/check" },
    ]) await denied(input);
    for (const date of [first - 1, last]) { state.time = date; await denied(); }
    state.time = first;
    for (const mode of [true, null, "false"]) { state.memorial = mode; await denied(); }
    state.memorial = false;
    state.fail = true;
    await denied();
    state.fail = false;
    state.late = true;
    await denied();
    state.late = false;
    state.time = first;
    state.calls.length = 0;
    const ok = await request();
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("content-type"), "application/octet-stream");
    assert.equal(ok.headers.get("x-econmind-episode"), episodeSha256);
    assert.equal(createHash("sha256").update(Buffer.from(await ok.arrayBuffer())).digest("hex"), episodeSha256);
    assert.equal((await request({ path: "/check" })).status, 204);
    const sequence = ["/auth/v1/user", "/rest/v1/rpc/has_econmind_beta_access", "/rest/v1/rpc/get_memorial_mode"];
    assert.deepEqual(state.calls, [...sequence, ...sequence]);
    state.member = false;
    await denied({ path: "/check" });
    await denied();
  });
