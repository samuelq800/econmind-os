// Private, offline. No Wrangler or deployment API; all auth responses are synthetic.
// Usage: node edge.test.mjs /path/to/private/episode /path/to/pinned/node_modules
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFile, mkdtemp, writeFile, rm, lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const deps = createRequire(resolve(process.argv[3], "test.cjs"));
assert.equal(deps("miniflare/package.json").version, "5.20261210.1");
assert.equal(deps("workerd/package.json").version, "1.20261210.1");
const { Miniflare, convertV4MiniflareOptions, buildAssetManifest, Response: EdgeResponse } = deps("miniflare");
const cfg = JSON.parse(await readFile(join(HERE, "wrangler.review.json"), "utf8"));
const workerPath = join(HERE, cfg.main);
const sha = b => createHash("sha256").update(b).digest("hex");
const hash = "af75d6030c2a85b051539e8b1b83e9b37283bebc743f3eebde08c2f06a58835d";
const site = "https://econmind.group";
const path = "/beta/christmas", check = path + "/check", asset = "/" + hash + ".episode";
const expected = ["GET /auth/v1/user", "POST /rest/v1/rpc/has_econmind_beta_access",
  "POST /rest/v1/rpc/get_memorial_mode"];
assert.equal(cfg.workers_dev, false);
assert.equal(cfg.preview_urls, false);
assert.equal(cfg.assets.run_worker_first, true);
assert.equal(cfg.vars.ECONMIND_BETA_ENABLED, "false");
assert.deepEqual(cfg.routes.map(x => x.pattern), [site + path, site + check]);

// A random in-memory fixture identifier. Never printed or written.
const fixture = randomUUID();
const upstream = "https://authority.invalid";
const account = "illustration-A";
const base = { Origin: site, Authorization: "Bearer " + fixture, "X-EconMind-Account": account };
const bindings = { ...cfg.vars, ECONMIND_BETA_ENABLED: "true",
  ECONMIND_BETA_SUPABASE_ORIGIN: upstream, ECONMIND_BETA_SUPABASE_PUBLISHABLE_KEY: "illustration" };
let state = "allow";
let violations = 0;
const trace = [];
async function authority(r) {
  const url = new URL(r.url);
  const call = r.method + " " + url.pathname;
  if (url.origin !== upstream || url.search || !expected.includes(call) ||
      r.headers.get("authorization") !== base.Authorization || r.headers.get("apikey") !== "illustration" ||
      r.headers.has("cookie") || r.headers.has("range") || r.headers.has("x-econmind-account") ||
      (r.method === "POST" && await r.text() !== "{}")) {
    violations++;
    return new EdgeResponse(null, { status: 403 });
  }
  trace.push(call);
  if (state === "error") return new EdgeResponse(null, { status: 503 });
  if (state === "redirect") return new EdgeResponse(null, { status: 302, headers: { location: "https://other.invalid/" } });
  if (call === expected[0]) return EdgeResponse.json({ id: account, is_anonymous: state === "anonymous" });
  if (call === expected[1]) return EdgeResponse.json(state === "bad-role" ? "true" : state !== "revoked");
  return EdgeResponse.json(state === "bad-memorial" ? null : state === "memorial");
}

const temp = await mkdtemp(join(tmpdir(), "private-os-edge-"));
let index = 0, completed = 0;
async function exercise(label, bytes, vars, exec) {
  const directory = join(temp, String(++index));
  const { mkdir } = await import("node:fs/promises");
  await mkdir(directory, {mode: 0o700});
  if (bytes) await writeFile(join(directory, asset.slice(1)), bytes, {mode: 0o600, flag: "wx"});
  // The local engine uses path + mtime, not Wrangler's content hash. Test-only
  // metadata is pinned BEFORE launch and only after validating the local bytes.
  // Never use it in the deployment config or learn an ETag from an HTTP response.
  if (bytes && bytes.length === 15505680 && sha(bytes) === hash && vars === bindings) {
    const { assetsReverseMap } = await buildAssetManifest(directory);
    assert.equal(Object.keys(assetsReverseMap).length, 1);
    vars = { ...vars, ECONMIND_BETA_CHRISTMAS_ASSET_TAG: Object.keys(assetsReverseMap)[0] };
  }
  const mf = new Miniflare(convertV4MiniflareOptions({ cf: false, logRequests: false,
    host: "127.0.0.1", port: 0,
    workers: [{ name: cfg.name, compatibilityDate: cfg.compatibility_date, compatibilityFlags: cfg.compatibility_flags, modules: true, scriptPath: workerPath,
    bindings: vars, outboundService: authority,
    assets: { directory, binding: cfg.assets.binding, run_worker_first: cfg.assets.run_worker_first,
      routerConfig: { has_user_worker: true }, assetConfig: { html_handling: cfg.assets.html_handling,
        not_found_handling: cfg.assets.not_found_handling } } }],
  }));
  const prior = completed;
  try {
    await mf.ready;
    const send = async (route, status, calls, method = "POST", headers = base, host = site) => {
      trace.length = 0;
      const res = await mf.dispatchFetch(host + route, { method, headers, redirect: "manual" });
      assert.equal(res.status, status, label + ": unexpected status " + res.status + " on request " + (completed + 1));
      assert.deepEqual(trace, expected.slice(0, calls));
      assert.equal(violations, 0);
      assert.equal(res.headers.get("Cache-Control"), "private, no-store, max-age=0");
      assert.equal(res.headers.get("Vary"), "*");
      assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
      assert.equal(res.headers.get("Permissions-Policy"), "camera=(), microphone=()");
      assert.equal(res.headers.get("Content-Security-Policy"), "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
      for (const h of ["Location", "ETag", "Content-Range", "Set-Cookie", "Access-Control-Allow-Origin"])
        assert.equal(res.headers.has(h), false);
      assert.equal(res.headers.get("X-EconMind-Episode"), status === 404 ? null : hash);
      const data = Buffer.from(await res.arrayBuffer());
      if (status === 200) {
        assert.equal(res.headers.get("Content-Length"), "15505680");
        assert.equal(data.byteLength, 15505680);
        assert.equal(sha(data), hash);
        assert.equal(res.headers.get("Content-Type"), "application/octet-stream");
      } else assert.equal(data.byteLength, 0);
      completed++;
    };
    await exec(send);
    console.log("PASS " + label + " | requests=" + (completed - prior));
  } finally {
    await mf.dispose();
    await rm(directory, { force: true, recursive: true });
  }
}

try {
  // Use harmless bytes first so a failed Worker-first check halts before private file staging.
  await exercise("direct static path canary", Buffer.from("TEST_ONLY"), bindings, async send => {
    for (const method of ["GET", "HEAD", "POST"]) await send(asset, 404, 0, method, {});
    await send(asset, 404, 0, "GET", { ...base, "Sec-Fetch-Mode": "navigate", Accept: "text/html" });
    await send(asset, 404, 0, "GET", { ...base, Range: "bytes=0-2" });
    await send(path, 404, 3);
  });
  assert.equal((await lstat(process.argv[2])).isFile(), true);
  const bytes = await readFile(process.argv[2]);
  assert.equal(bytes.length, 15505680);
  assert.equal(sha(bytes), hash);
  await exercise("disabled default", bytes, cfg.vars, async send => {
    await send(path, 404, 0);
    await send(check, 404, 0);
  });
  await exercise("local metadata does not satisfy production pin", bytes, { ...bindings }, async send => {
    await send(check, 404, 3); await send(path, 404, 3);
  });
  await exercise("current fixed asset and live synthetic role", bytes, bindings, async send => {
    await send(check, 204, 3);
    await send(check, 204, 3);
    for (const method of ["GET", "HEAD", "POST"]) await send(asset, 404, 0, method, {});
    await send(asset, 404, 0, "POST", base);
    await send(asset, 404, 0, "GET", { ...base, "Sec-Fetch-Mode": "navigate", Accept: "text/html" });
    for (const p of [path,check]) {
      for (const method of ["GET", "HEAD", "OPTIONS"]) await send(p, 404, 0, method);
      await send(p + "/", 404, 0);
      await send(p + "?extra=1", 404, 0);
      await send(p, 404, 0, "POST", {}, site);
      await send(p, 404, 0, "POST", { ...base, Origin: "https://other.invalid" });
      await send(p, 404, 0, "POST", base, "https://preview.invalid");
      await send(p, 404, 1, "POST", { ...base, "X-EconMind-Account": "illustration-B" });
    }
    for (const p of ["/", "/beta/session", "/beta/api/status", "/beta", "/christmas-v2.episode"])
      await send(p, 404, 0);
    for (const [s,n] of [["anonymous",1],["error",1],["redirect",1],["bad-role",2],["memorial",3],["bad-memorial",3]]) {
      state = s; await send(path, 404, n);
    }
    state = "allow";
    await send(path, 200, 3, "POST", { ...base, "If-None-Match": "*", Range: "bytes=1-2", Cookie: "fake=ignored" });
    await send(check, 204, 3);
    state = "revoked";
    await send(check, 404, 2); await send(path, 404, 2);
    state = "allow";
  });
  const changed = Buffer.from(bytes);
  changed[0] ^= 1;
  await exercise("same size wrong bytes", changed, bindings, async send => {
    await send(path, 404, 3); await send(check, 404, 3);
  });
  await exercise("missing file", null, bindings, async send => {
    await send(path, 404, 3); await send(check, 404, 3);
  });
  console.log("PASS dispatched=" + completed + " unmatched egress=" + violations + " real network/auth=none");
} finally {
  await rm(temp, { recursive: true, force: true });
}
