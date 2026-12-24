import { createHash } from "node:crypto";
// Formatting-only boundary for a trusted PREOPEN_SESSION_AWAITING_REGISTRATION
// journal record. This is not a host attestation, issuer, or authorization.
const worldId = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const writer = "world_v2_preopen_writer";
const fail = () => {
  throw Error("PREOPEN_WRITER_OBSERVATION_INVALID");
};
const ref = /^[A-Z][A-Z0-9_-]{0,255}$/;
const holder = /^[A-Z][A-Z0-9]*([_-][A-Z0-9]+)*$/;
function exactKeys(value, fields) {
  return (
    value &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).sort().join(",") === fields.slice().sort().join(",")
  );
}
export function normalizePgTimestamp(value) {
  if (typeof value !== "string") fail();
  // PostgreSQL timestamptz::text: fractional seconds may be absent or 1–6
  // digits; numeric timezone can be HH or HH:MM. Refuse timezone names.
  const match =
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::\d{2})?)$/.exec(
      value,
    );
  if (!match) fail();
  const [, date, time, fraction = "", offset] = match;
  if (
    (value.includes("T") && (offset !== "Z" || fraction.length < 3)) ||
    (value.includes(" ") && offset === "Z")
  )
    fail();
  const padded = fraction.padEnd(6, "0");
  const local = date + "T" + time + "." + padded.slice(0, 3) + "Z";
  const localMs = Date.parse(local);
  if (!Number.isFinite(localMs) || new Date(localMs).toISOString() !== local)
    fail();
  const zone =
    offset === "Z" ? "Z" : offset.length === 3 ? offset + ":00" : offset;
  if (zone !== "Z" && (+zone.slice(1, 3) > 15 || +zone.slice(4, 6) > 59))
    fail();
  const ms = Date.parse(local.slice(0, -1) + zone);
  if (!Number.isFinite(ms)) fail();
  const utc = new Date(ms).toISOString();
  if (!/^\d{4}-/.test(utc)) fail();
  return utc.slice(0, -1) + padded.slice(3) + "Z";
}
export function normalizeWriterObservation(event, expected) {
  if (
    !exactKeys(expected, ["worldId", "holderId", "registrationRef"]) ||
    expected.worldId !== worldId ||
    typeof expected.holderId !== "string" ||
    !holder.test(expected.holderId) ||
    typeof expected.registrationRef !== "string" ||
    !ref.test(expected.registrationRef) ||
    !exactKeys(event, [
      "event",
      "worldId",
      "holder",
      "registrationRef",
      "writerSession",
      "clockStarted",
    ]) ||
    event.event !== "PREOPEN_SESSION_AWAITING_REGISTRATION" ||
    event.worldId !== expected.worldId ||
    event.holder !== expected.holderId ||
    event.registrationRef !== expected.registrationRef ||
    event.clockStarted !== false
  )
    fail();
  const row = event.writerSession;
  if (
    !exactKeys(row, [
      "login",
      "effective_login",
      "auth",
      "login_oid",
      "session_pid",
      "server_start",
      "backend_start",
      "read_only",
    ]) ||
    row.login !== writer ||
    row.effective_login !== writer ||
    row.auth !== "scram-sha-256:" + writer ||
    row.read_only !== "off" ||
    typeof row.login_oid !== "string" ||
    !/^[1-9][0-9]{0,9}$/.test(row.login_oid) ||
    +row.login_oid > 4294967295 ||
    !Number.isSafeInteger(row.session_pid) ||
    row.session_pid < 1 ||
    row.session_pid > 2147483647
  )
    fail();
  const serverStart = normalizePgTimestamp(row.server_start);
  const backendStart = normalizePgTimestamp(row.backend_start);
  if (serverStart > backendStart) fail();
  return Object.freeze({
    classification: "FORMAT_ONLY_NOT_HOST_ATTESTATION",
    worldId,
    holderId: expected.holderId,
    registrationRef: expected.registrationRef,
    login: writer,
    loginOid: +row.login_oid,
    sessionPid: row.session_pid,
    serverStart,
    backendStart,
    canIssue: false,
    canRegister: false,
    canStart: false,
  });
}

// Native journal evidence is hashed exactly as supplied, before formatting.
// JSON.stringify is the producer's actual format; the equality check rejects
// duplicate keys, alternate encodings, extra lines and trailing whitespace.
// The caller is responsible for establishing journal provenance independently.
export function normalizeWriterJournal(raw, expected) {
  if (!Buffer.isBuffer(raw) || raw.length < 1 || raw.length > 8192) fail();
  const input = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(raw);
  const line = input.endsWith("\n") ? input.slice(0, -1) : input;
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    fail();
  }
  if (JSON.stringify(event) !== line) fail();
  const observation = normalizeWriterObservation(event, expected);
  return Object.freeze({
    ...observation,
    source: "PREOPEN_SESSION_AWAITING_REGISTRATION",
    journalBytes: raw.length,
    journalSha256: createHash("sha256").update(raw).digest("hex"),
    provenanceVerified: false,
  });
}
