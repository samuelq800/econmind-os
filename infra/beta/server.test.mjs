import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createBetaServer } from "./server.mjs";

const siteOrigin = "http://localhost:3092";
const authorized = new Set(["superme-one", "superme-two"]);
const valid = new Set([...authorized, "ordinary-admin", "regular-user", "inactive-superme"]);
let authorityUnavailable = false;
let time = 0;

async function authority(url, { headers, method, body, cache }) {
  assert.equal(cache, "no-store");
  assert.equal(headers.apikey, "test-publishable-key");
  const token = headers.Authorization.slice("Bearer ".length);
  if (url.endsWith("/auth/v1/user")) {
    return valid.has(token) ? Response.json({ id: token }) : new Response(null, { status: 401 });
  }
  assert.equal(url, "https://supabase.invalid/rest/v1/rpc/is_credential_source_observer");
  assert.equal(method, "POST");
  assert.deepEqual(JSON.parse(body), {});
  if (authorityUnavailable) throw new Error("authority unavailable");
  return Response.json(authorized.has(token));
}

async function start(t, enabled = true) {
  const server = createBetaServer({
    enabled,
    siteOrigin,
    supabaseOrigin: "https://supabase.invalid",
    supabaseKey: "test-publishable-key",
    fetcher: authority,
    now: () => time,
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

function exchange(base, token, { check = false, origin = siteOrigin } = {}) {
  return fetch(`${base}/beta/session${check ? "?check=1" : ""}`, {
    method: "POST",
    headers: { Origin: origin, Authorization: `Bearer ${token}` },
  });
}

async function verifyDenied(base, headers = {}) {
  for (const path of ["/beta/", "/beta/api/status"]) {
    const result = await fetch(base + path, { headers });
    assert.equal(result.status, 404);
    assert.match(result.headers.get("Cache-Control"), /private, no-store/);
    assert.equal(await result.text(), "");
  }
}

test("only active superme can open the protected page and API", async (t) => {
  const base = await start(t);
  for (const account of ["superme-one", "superme-two"]) {
    const check = await exchange(base, account, { check: true });
    assert.equal(check.status, 204);
    assert.equal(check.headers.get("Set-Cookie"), null);
    await verifyDenied(base);
    const admission = await exchange(base, account);
    assert.equal(admission.status, 204);
    const cookie = admission.headers.get("Set-Cookie");
    assert.match(cookie, /Path=\/beta; Max-Age=300; HttpOnly; Secure; SameSite=Strict/);
    const headers = { Cookie: cookie.split(";")[0] };
    const page = await fetch(base + "/beta/", { headers });
    assert.equal(page.status, 200);
    assert.match(page.headers.get("Cache-Control"), /private, no-store/);
    assert.equal(page.headers.get("Vary"), "*");
    assert.match(await page.text(), /No Beta releases are available/);
    const api = await fetch(base + "/beta/api/status", { headers });
    assert.equal(api.status, 200);
    assert.match(api.headers.get("Cache-Control"), /private, no-store/);
    assert.deepEqual(await api.json(), { releases: [] });
    await verifyDenied(base);
    const logout = await fetch(base + "/beta/session", { method: "DELETE", headers: { ...headers, Origin: siteOrigin } });
    assert.equal(logout.status, 204);
    await verifyDenied(base, headers);
  }
});

test("ordinary roles, inactive superme, forged tokens or cookie and cross-origin requests are denied", async (t) => {
  const base = await start(t);
  for (const account of ["ordinary-admin", "regular-user", "inactive-superme", "unverified", "forged"]) {
    for (const check of [false, true]) {
      const response = await exchange(base, account, { check });
      assert.equal(response.status, 404);
      assert.equal(response.headers.get("Set-Cookie"), null);
    }
  }
  assert.equal((await exchange(base, "superme-one", { origin: "https://other.invalid" })).status, 404);
  await verifyDenied(base, { Cookie: "__Secure-econmind-beta=true; beta=true" });
  await verifyDenied(base, { Authorization: "Bearer ordinary-admin", "X-EconMind-Beta": "true" });
});

test("access fails closed after disablement, permission verification failure or session expiry", async (t) => {
  const disabled = await start(t, false);
  assert.equal((await exchange(disabled, "superme-one")).status, 404);
  await verifyDenied(disabled);

  const base = await start(t);
  const admission = await exchange(base, "superme-one");
  const headers = { Cookie: admission.headers.get("Set-Cookie").split(";")[0] };
  try {
    authorityUnavailable = true;
    await verifyDenied(base, headers);
    assert.equal((await exchange(base, "superme-one")).status, 404);
  } finally {
    authorityUnavailable = false;
  }
  time = 300_000;
  await verifyDenied(base, headers);
});

test("Archive cannot surface without its own explicit protected configuration", async (t) => {
  const url = await start(t);
  const session = await exchange(url, "superme-one");
  assert.equal(session.status,204);
  const headers={ Cookie:session.headers.get("set-cookie").split(";")[0] };
  const status = await fetch(url+"/beta/api/status",{headers});
  assert.deepEqual(await status.json(),{releases:[]});
  assert.equal((await fetch(url+"/beta/archive",{headers})).status,404);
  assert.equal((await fetch(url+"/beta/archive/client.js",{headers})).status,404);
});
