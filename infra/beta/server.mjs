import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { archivePilot } from "./archive-pilot.mjs";

const cookieName = "__Secure-econmind-beta";
const sessionTTL = 5 * 60 * 1000;
const responseHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  // Cache Storage also rejects Vary: *, including an older service worker.
  Vary: "*",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy":
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Referrer-Policy": "no-referrer",
};

function send(response, status, body = "", headers = {}) {
  response.writeHead(status, { ...responseHeaders, ...headers });
  response.end(body);
}

function sessionCookie(value, maxAge) {
  return `${cookieName}=${value}; Path=/beta; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

export function createBetaServer({
  enabled = false,
  siteOrigin,
  supabaseOrigin,
  supabaseKey,
  fetcher = fetch,
  archive = undefined,
  now = Date.now,
} = {}) {
  const archiveAllowed = new Set(archive?.allowed);
  const archiveConfigured =
    archiveAllowed.size === 2 &&
    [...archiveAllowed].every(
      (id) =>
        typeof id === "string" &&
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id),
    );
  const configured = enabled && siteOrigin && supabaseOrigin && supabaseKey;
  const sessions = new Map();

  async function isAuthorized(token) {
    if (!configured || !token) return null;
    const headers = { apikey: supabaseKey, Authorization: `Bearer ${token}` };
    const options = {
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    };
    try {
      const user = await fetcher(`${supabaseOrigin}/auth/v1/user`, options);
      const identity = user.ok ? (await user.json())?.id : null;
      if (typeof identity !== "string") return null;
      const role = await fetcher(
        `${supabaseOrigin}/rest/v1/rpc/is_credential_source_observer`,
        {
          ...options,
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: "{}",
        },
      );
      return role.ok && (await role.json()) === true ? identity : null;
    } catch {
      return null;
    }
  }

  async function handle(request, response) {
    const path = new URL(request.url, "http://localhost").pathname.replace(
      /\/$/,
      "",
    );
    const { method } = request;
    const sessionKey = request.headers.cookie
      ?.split(/;\s*/)
      .find((part) => part.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1);
    if (!configured) return send(response, 404);

    if (path === "/beta/session" && ["POST", "DELETE"].includes(method)) {
      if (request.headers.origin !== siteOrigin) return send(response, 404);
      if (method === "DELETE") {
        sessions.delete(sessionKey);
        return send(response, 204, "", { "Set-Cookie": sessionCookie("", 0) });
      }

      const token = /^Bearer ([^\s,]+)$/.exec(
        request.headers.authorization ?? "",
      )?.[1];
      if (!(await isAuthorized(token))) return send(response, 404);
      // Eligibility checks do not create a browser session.
      if (
        new URL(request.url, "http://localhost").searchParams.get("check") ===
        "1"
      )
        return send(response, 204);

      const time = now();
      for (const [key, session] of sessions) {
        if (session.expiresAt <= time) sessions.delete(key);
      }
      sessions.delete(sessionKey);
      if (sessions.size >= 128) return send(response, 503);
      const key = randomBytes(32).toString("base64url");
      sessions.set(key, { token, expiresAt: time + sessionTTL });
      return send(response, 204, "", {
        "Set-Cookie": sessionCookie(key, sessionTTL / 1000),
      });
    }

    const archivePath =
      path === "/beta/archive" || path.startsWith("/beta/archive/");
    if (
      !archivePath &&
      (method !== "GET" || (path !== "/beta" && path !== "/beta/api/status"))
    )
      return send(response, 404);
    if (archivePath && !archiveConfigured) return send(response, 404);
    const session = sessions.get(sessionKey);
    const actor =
      session && session.expiresAt > now()
        ? await isAuthorized(session.token)
        : null;
    if (
      !actor ||
      sessions.get(sessionKey) !== session ||
      session.expiresAt <= now()
    ) {
      return send(response, 404, "", { "Set-Cookie": sessionCookie("", 0) });
    }

    if (archivePath) {
      if (!archiveAllowed.has(actor)) return send(response, 404);
      if (method !== "GET" && request.headers.origin !== siteOrigin)
        return send(response, 404);
      return archivePilot({
        request,
        response,
        path,
        actor,
        token: session.token,
        send,
        supabaseOrigin,
        supabaseKey,
        fetcher,
      });
    }
    const archiveVisible = archiveConfigured && archiveAllowed.has(actor);
    if (path === "/beta/api/status") {
      return send(
        response,
        200,
        JSON.stringify({
          releases: archiveVisible ? ["activity-archive"] : [],
        }),
        { "Content-Type": "application/json; charset=utf-8" },
      );
    }
    return send(
      response,
      200,
      `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>EconMind OS Beta</title></head><body><main><h1>EconMind OS Beta</h1>
${archiveVisible ? '<p><a href="/beta/archive">Activity Archive</a></p>' : "<p>No Beta releases are available.</p>"}<a href="/">Return to EconMind OS</a></main></body></html>`,
      { "Content-Type": "text/html; charset=utf-8" },
    );
  }

  return createServer((request, response) => {
    void handle(request, response).catch(() => send(response, 404));
  });
}

function origin(value, allowHttpLoopback = false) {
  try {
    const parsed = new URL(value);
    if (parsed.origin !== value) return undefined;
    if (
      parsed.protocol === "https:" ||
      (allowHttpLoopback &&
        parsed.protocol === "http:" &&
        parsed.hostname === "localhost")
    ) {
      return parsed.origin;
    }
  } catch {
    return undefined;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const siteOrigin = origin(process.env.ECONMIND_BETA_SITE_ORIGIN, true);
  const local = siteOrigin?.startsWith("http://localhost:");
  const supabaseOrigin = origin(
    process.env.ECONMIND_BETA_SUPABASE_ORIGIN,
    local,
  );
  const supabaseKey = process.env.ECONMIND_BETA_SUPABASE_PUBLISHABLE_KEY;
  const enabled = process.env.ECONMIND_BETA_ENABLED === "true";
  const port = Number(process.env.ECONMIND_BETA_PORT ?? 3093);
  // Leave disabled until the isolated project's Archive SQL, private bucket,
  // checked verifier and gateway have passed acceptance. Never configure this
  // branch with the Stable Supabase project or hard-code real account IDs.
  const archive =
    process.env.ECONMIND_ARCHIVE_BETA_ENABLED === "true"
      ? {
          allowed: process.env.ECONMIND_ARCHIVE_BETA_TESTERS?.split(",").map(
            (id) => id.trim(),
          ),
        }
      : undefined;
  createBetaServer({
    enabled,
    siteOrigin,
    supabaseOrigin,
    supabaseKey,
    archive,
  }).listen(port, "127.0.0.1", () =>
    console.log(`EconMind Beta server on loopback port ${port}`),
  );
}
