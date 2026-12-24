// World administration stays on the OS origin; the access token is used only
// in the Authorization header of the fixed, approved HTTPS API.
const api = "https://world-api.econmind.group/v1/admin/season-1";
const maxBytes = 32_768;
const versionPattern = /^[A-Za-z0-9._:-]{1,256}$/;
const idPattern = /^[A-Za-z0-9._:-]{1,256}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const tokenPattern = /^[A-Za-z0-9._~-]+$/;

export type StartReceipt = {
  id: string;
  sha256: string;
  committedAt: string;
};

export type LaunchStatus =
  | { status: "hold"; readinessVersion: null }
  | { status: "ready"; readinessVersion: string }
  | { status: "started"; readinessVersion: null; receipt: StartReceipt };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Match the backend's exact response shape. A malformed response must not
// enable the operator's start control or be presented as a committed receipt.
function exactKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length &&
    actual.every((key, index) => key === expected[index]);
}

function validUtcTimestamp(value: string): boolean {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/.exec(value);
  const date = match?.[1];
  if (!date || date.startsWith("0000-")) return false;
  const canonical = `${date}.${(match?.[2] ?? "").padEnd(3, "0")}Z`;
  const millis = Date.parse(canonical);
  return Number.isFinite(millis) && new Date(millis).toISOString() === canonical;
}

function parseReceipt(value: unknown): StartReceipt {
  if (
    !isRecord(value) ||
    !exactKeys(value, ["id", "sha256", "committedAt"]) ||
    typeof value.id !== "string" ||
    !idPattern.test(value.id) ||
    typeof value.sha256 !== "string" ||
    !digestPattern.test(value.sha256) ||
    typeof value.committedAt !== "string" ||
    !validUtcTimestamp(value.committedAt)
  ) throw new Error("WORLD_START_RECEIPT_INVALID");
  return { id: value.id, sha256: value.sha256, committedAt: value.committedAt };
}

export function parseLaunchStatus(value: unknown): LaunchStatus {
  if (!isRecord(value) || value.ok === false)
    throw new Error("WORLD_START_STATUS_INVALID");
  if (
    value.status === "hold" && value.readinessVersion === null &&
    exactKeys(value, ["status", "readinessVersion"])
  )
    return { status: "hold", readinessVersion: null };
  if (
    value.status === "ready" &&
    typeof value.readinessVersion === "string" &&
    versionPattern.test(value.readinessVersion) &&
    exactKeys(value, ["status", "readinessVersion"])
  ) return { status: "ready", readinessVersion: value.readinessVersion };
  if (
    value.status === "started" && value.readinessVersion === null &&
    exactKeys(value, ["status", "readinessVersion", "receipt"])
  )
    return { status: "started", readinessVersion: null, receipt: parseReceipt(value.receipt) };
  throw new Error("WORLD_START_STATUS_INVALID");
}

async function limitedJson(response: Response): Promise<unknown> {
  if (
    response.status !== 200 ||
    response.redirected ||
    (response.headers.get("content-type") ?? "").split(";", 1)[0]?.trim().toLowerCase() !== "application/json" ||
    response.body === null
  ) throw new Error("WORLD_START_STATUS_UNAVAILABLE");
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes))
    throw new Error("WORLD_START_RESPONSE_TOO_LARGE");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("WORLD_START_RESPONSE_TOO_LARGE");
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

type Transport = typeof fetch;
function authHeaders(token: string): Record<string, string> {
  if (token.length === 0 || token.length > 8192 || !tokenPattern.test(token))
    throw new Error("WORLD_START_SESSION_INVALID");
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

export async function readWorldLaunchStatus(
  token: string,
  signal: AbortSignal,
  request: Transport = fetch,
): Promise<LaunchStatus> {
  const response = await request(`${api}/status`, {
    method: "GET", headers: authHeaders(token), signal, cache: "no-store",
    credentials: "omit", redirect: "error", mode: "cors",
  });
  return parseLaunchStatus(await limitedJson(response));
}

// Call only from the explicit operator gesture. Never retry automatically.
export async function submitWorldLaunch(
  token: string,
  readinessVersion: string,
  idempotencyKey: string,
  signal: AbortSignal,
  request: Transport = fetch,
): Promise<Extract<LaunchStatus, { status: "started" }>> {
  if (
    !versionPattern.test(readinessVersion) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)
  ) throw new Error("WORLD_START_REQUEST_INVALID");
  const response = await request(`${api}/start`, {
    method: "POST", headers: {
      ...authHeaders(token), "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ readinessVersion }),
    signal, cache: "no-store", credentials: "omit", redirect: "error", mode: "cors",
  });
  const status = parseLaunchStatus(await limitedJson(response));
  if (status.status !== "started") throw new Error("WORLD_START_COMMIT_UNVERIFIED");
  return status;
}
