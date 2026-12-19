// Private review only. No catch-all fetch, no origin fallback, no public asset URL.
// OS #203 f6ae7a9b guard, headers and time window. Only local exports removed. See verify.py.
const episodeSha256 = "af75d6030c2a85b051539e8b1b83e9b37283bebc743f3eebde08c2f06a58835d";

function inChristmasWindow(time) {
  return time >= Date.parse("2026-12-19T00:00:00+08:00") &&
    time < Date.parse("2026-12-27T00:00:00+08:00");
}

const responseHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  // Cache Storage also rejects Vary: *, including an older service worker.
  Vary: "*",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Permissions-Policy": "camera=(), microphone=()",
  "Referrer-Policy": "no-referrer",
};

const SITE = "https://econmind.group";
const READ = SITE + "/beta/christmas";
const CHECK = READ + "/check";
const ASSET = "https://assets.invalid/" + episodeSha256 + ".episode";
const SIZE = 15505680;

function deny() {
  return new Response(null, { status: 404, headers: responseHeaders });
}

async function handle(request, env) {
  const check = request.url === CHECK;
  if (request.method !== "POST" || (!check && request.url !== READ) ||
      request.headers.get("Origin") !== SITE || env.ECONMIND_BETA_SITE_ORIGIN !== SITE ||
      !inChristmasWindow(Date.now())) return deny();
  const account = request.headers.get("X-EconMind-Account");
  const token = /^Bearer ([^\s,]+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!account || !token) return deny();

  // Operator-supplied bindings only. Nothing in the request can choose the upstream.
  const supabaseOrigin = env.ECONMIND_BETA_SUPABASE_ORIGIN;
  const supabaseKey = env.ECONMIND_BETA_SUPABASE_PUBLISHABLE_KEY;
  // This version's independent deployment pin, never a value learned from a request.
  const assetTag = env.ECONMIND_BETA_CHRISTMAS_ASSET_TAG;
  if (typeof assetTag !== "string" || !/^[0-9a-f]{32}$/.test(assetTag)) return deny();
  const configured = env.ECONMIND_BETA_ENABLED === "true" && supabaseOrigin && supabaseKey;
  if (!configured || typeof supabaseKey !== "string" || typeof supabaseOrigin !== "string" ||
      !supabaseOrigin.startsWith("https://") || new URL(supabaseOrigin).origin !== supabaseOrigin ||
      !env.ASSETS || typeof env.ASSETS.fetch !== "function") return deny();
  const fetcher = fetch;

  async function isAuthorized(token, holidayUser = null) {
    if (!configured || !token) return false;
    const headers = { apikey: supabaseKey, Authorization: `Bearer ${token}` };
    const options = { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000) };
    try {
      const user = await fetcher(`${supabaseOrigin}/auth/v1/user`, options);
      if (!user.ok) return false;
      const identity = await user.json();
      if (typeof identity?.id !== "string") return false;
      if (holidayUser !== null && (identity.id !== holidayUser || identity.is_anonymous !== false)) return false;
      const role = await fetcher(`${supabaseOrigin}/rest/v1/rpc/has_econmind_beta_access`, {
        ...options,
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: "{}",
      });
      if (!role.ok || (await role.json()) !== true) return false;
      if (holidayUser === null) return true;
      // The existing memorial flag has priority. Never fall back to a guest/local release.
      const memorial = await fetcher(`${supabaseOrigin}/rest/v1/rpc/get_memorial_mode`, {
        ...options, method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
      });
      return memorial.ok && (await memorial.json()) === false;
    } catch {
      return false;
    }
  }

  if (!(await isAuthorized(token, account)) || !inChristmasWindow(Date.now())) return deny();

  // A new internal request per authorized POST. Never pass caller-controlled headers.
  const file = await env.ASSETS.fetch(new Request(ASSET, {
    method: check ? "HEAD" : "GET", redirect: "error",
  }));
  const length = file.headers.get("Content-Length");
  if (file.status !== 200 || file.redirected || file.headers.get("ETag") !== '"' + assetTag + '"' ||
      (length !== null && length !== String(SIZE)) || file.headers.has("Content-Range") ||
      (check ? file.body !== null : !file.body) || !inChristmasWindow(Date.now())) {
    if (file.body) await file.body.cancel();
    return deny();
  }

  // Only live permission and the pinned current-version metadata are attested by /check.
  // Byte integrity belongs to release verification and the unchanged #203 browser gate.
  const headers = { ...responseHeaders, "X-EconMind-Episode": episodeSha256 };
  if (check) return new Response(null, { status: 204, headers });
  headers["Content-Type"] = "application/octet-stream";
  const { readable, writable } = new FixedLengthStream(SIZE);
  // A pipe failure errors the reader. Do not buffer, retry or switch to a fallback.
  void file.body.pipeTo(writable).catch(() => {});
  return new Response(readable, { status: 200, headers });
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch {
      return deny();
    }
  },
};
