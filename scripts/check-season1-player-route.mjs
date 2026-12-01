import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

export async function checkSeason1PlayerRoute(deploymentRef, request = fetch) {
  if (
    typeof deploymentRef !== "string" ||
    deploymentRef.length > 256 ||
    !/^[A-Z][A-Z0-9]*(?:[_-][A-Z0-9]+)*$/.test(deploymentRef)
  )
    throw new Error(
      "An admitted World player deployment reference is required.",
    );

  // The registered handler rejects anonymous callers before reading a seat or executing a command.
  const response = await request("https://econmind.group/v1/current-seat", {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://econmind.group",
    },
    body: JSON.stringify({
      schemaVersion: "world-current-seat-v1",
      requestId: crypto.randomUUID(),
    }),
    signal: AbortSignal.timeout(10000),
  });
  const directives = (response.headers.get("cache-control") ?? "")
    .toLowerCase()
    .split(",")
    .map((s) => s.trim());
  if (
    response.status !== 401 ||
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
    !directives.includes("no-store") ||
    !isDeepStrictEqual(await response.json().catch(() => null), {
      schemaVersion: "world-current-seat-v1",
      requestId: "00000000-0000-4000-8000-000000000000",
      ok: false,
      error: { code: "AUTHENTICATION_INVALID", retryable: false },
    })
  )
    throw new Error(
      "The registered same-origin World seat route is unavailable.",
    );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href &&
  process.env.NEXT_PUBLIC_WORLD_PLAYER_ENABLED === "true"
) {
  await checkSeason1PlayerRoute(
    process.env.NEXT_PUBLIC_WORLD_PLAYER_DEPLOYMENT_REF,
  );
}
