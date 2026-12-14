import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createActivityArchiveMemberClient } from "../../supabase/proposals/activity_archive_beta_client.mjs";

const document = readFileSync(new URL("./archive-pilot.html", import.meta.url));
const client = readFileSync(
  new URL("./archive-pilot-browser.js", import.meta.url),
);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fileLimit = 6 * 1024 * 1024;
const jsonHeaders = { "Content-Type": "application/json; charset=utf-8" };

async function bounded(request, maximum) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maximum) throw Object.assign(new Error(), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const readJson = async (request) => {
  try {
    return JSON.parse((await bounded(request, 32768)).toString("utf8"));
  } catch (error) {
    throw Object.assign(new Error(), { status: error.status ?? 400 });
  }
};

export async function archivePilot({
  request,
  response,
  path,
  actor,
  token,
  send,
  supabaseOrigin,
  supabaseKey,
  fetcher,
}) {
  if (request.method === "GET" && path === "/beta/archive") {
    return send(response, 200, document, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    });
  }
  if (request.method === "GET" && path === "/beta/archive/client.js") {
    return send(response, 200, client, {
      "Content-Type": "text/javascript; charset=utf-8",
    });
  }
  const timeout = AbortSignal.timeout(30000);
  const api = createActivityArchiveMemberClient(
    {
      enabled: true,
      getAccessToken: () => token,
      supabaseUrl: supabaseOrigin,
      publicKey: supabaseKey,
    },
    fetcher,
  );
  const json = (value) =>
    send(response, 200, JSON.stringify(value), jsonHeaders);
  try {
    if (request.method === "GET" && path === "/beta/archive/list") {
      return json({ ...(await api.list(timeout)), actor });
    }
    if (request.method === "POST" && path === "/beta/archive/create") {
      return json(await api.createDraft(timeout));
    }
    if (request.method === "POST" && path === "/beta/archive/save") {
      return json(await api.save(await readJson(request), timeout));
    }
    if (request.method === "POST" && path === "/beta/archive/withdraw") {
      const { id } = await readJson(request);
      return json(await api.withdraw(id, timeout));
    }
    if (request.method === "POST" && path === "/beta/archive/upload") {
      if (!uuid.test(request.headers["x-archive-id"] ?? ""))
        return send(response, 400);
      if (Number(request.headers["content-length"]) > fileLimit)
        return send(response, 413);
      const bytes = await bounded(request, fileLimit);
      const file = new File(
        [bytes],
        decodeURIComponent(request.headers["x-archive-name"] ?? ""),
        {
          type: request.headers["content-type"] ?? "",
        },
      );
      return json(
        await api.upload(
          {
            id: request.headers["x-archive-id"],
            version: Number(request.headers["x-archive-version"]),
            file,
          },
          timeout,
        ),
      );
    }
    const media = /^\/beta\/archive\/files\/([a-f0-9-]+)$/.exec(path);
    if (request.method === "GET" && media && uuid.test(media[1])) {
      const result = await api.read(media[1], { signal: timeout });
      if (!result.body) return send(response, 404);
      // The gateway verified access. Never relay redirects, upstream headers, or credentials.
      response.writeHead(200, {
        "Cache-Control": "private, no-store, max-age=0",
        Vary: "*",
        "X-Content-Type-Options": "nosniff",
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
        "Referrer-Policy": "no-referrer",
      });
      return await pipeline(Readable.fromWeb(result.body), response);
    }
  } catch (error) {
    if (response.headersSent) return response.destroy();
    const status = [400, 401, 403, 404, 409, 413, 415, 429].includes(
      error.status,
    )
      ? error.status
      : 503;
    return send(
      response,
      status,
      JSON.stringify({
        error:
          status === 503
            ? "Archive service is unavailable; refresh before retrying."
            : "Archive request was rejected.",
      }),
      jsonHeaders,
    );
  }
  return send(response, 404);
}
