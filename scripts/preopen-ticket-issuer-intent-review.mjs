import { createHash } from "node:crypto";
import { normalizeWriterJournal } from "./preopen-ticket-writer-observation-review.mjs";
import { reviewTicketManifest, fixed } from "./preopen-ticket-native-review.mjs";

// An immutable deployment intent is approved before starting the bounded writer
// session. Session observations are subsequently bound to that exact intent.
// Neither this module nor its output authenticates a GitHub approval or host.
const hex = /^[a-f0-9]{64}$/;
const sha = /^[a-f0-9]{40}$/;
const ref = /^[A-Z][A-Z0-9_-]{0,255}$/;
const holder = /^[A-Z][A-Z0-9]*([_-][A-Z0-9]+)*$/;
const fail = (reason) => { throw Error("PREOPEN_ISSUER_INTENT_" + reason); };
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const validHex = (x) => typeof x === "string" && hex.test(x) && !/^0+$/.test(x);
const validSha = (x) => typeof x === "string" && sha.test(x) && !/^0+$/.test(x);
const fields = [
  "purpose", "worldId", "registrationRef", "holderId", "osCommit", "worldCommit",
  "imageSha256", "nodeConfigSha256", "hostAttestationSha256",
  "capacityBindingSha256", "instanceSha256", "priorLoginRunId",
  "priorLoginManifestSha256", "expiresAt",
].sort();
function canonical(value, keys) {
  return JSON.stringify(Object.fromEntries(keys.map((key) => [key, value[key]])));
}
function timestamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) fail("TIME");
  const at = Date.parse(value);
  if (!Number.isFinite(at) || new Date(at).toISOString() !== value) fail("TIME");
  return at;
}
export function reviewIssuerIntent(intent, now = Date.now()) {
  if (!intent || Object.getPrototypeOf(intent) !== Object.prototype ||
      Object.keys(intent).sort().join(",") !== fields.join(",")) fail("FIELDS");
  if (intent.purpose !== "ISSUE_ONE_PREOPEN_TICKET_NO_START" || intent.worldId !== fixed.worldId ||
      typeof intent.registrationRef !== "string" || !ref.test(intent.registrationRef) ||
      typeof intent.holderId !== "string" || !holder.test(intent.holderId)) fail("IDENTITY");
  for (const key of ["imageSha256", "nodeConfigSha256", "hostAttestationSha256", "capacityBindingSha256",
    "instanceSha256", "priorLoginManifestSha256"]) if (!validHex(intent[key])) fail(key);
  if (!validSha(intent.osCommit) || !validSha(intent.worldCommit)) fail("COMMITS");
  if (typeof intent.priorLoginRunId !== "string" || !/^[1-9][0-9]{0,15}$/.test(intent.priorLoginRunId) ||
      !Number.isSafeInteger(Number(intent.priorLoginRunId))) fail("PRIOR_LOGIN");
  const expiry = timestamp(intent.expiresAt);
  if (!Number.isSafeInteger(now) || expiry - now < fixed.ttlMs || expiry - now > 3600000) fail("EXPIRY");
  return Object.freeze({ canonical: canonical(intent, fields), intentSha256: hash(canonical(intent, fields)),
    expiresAt: intent.expiresAt, canIssue: false, canRegister: false, canStart: false });
}
// Real caller must independently verify native protected intent approval,
// immutable exact image/config/host and trusted journal receipt. The clock
// is the observer's freshly recorded UTC time, NEVER replayed or fabricated.
// No SQL, network, secrets, writes or state changes here.
export function bindWriterObservation(intent, rawJournal, observedAt, now = Date.now()) {
  const reviewed = reviewIssuerIntent(intent, now);
  const observed = timestamp(observedAt);
  if (observed > now || now - observed > 90000) fail("STALE_OBSERVATION");
  const normalized = normalizeWriterJournal(rawJournal, {
    worldId: intent.worldId, registrationRef: intent.registrationRef, holderId: intent.holderId,
  });
  const validUntil = new Date(Math.min(now + 120000, timestamp(intent.expiresAt))).toISOString();
  const manifest = {
    ...fixed, registrationRef: intent.registrationRef, holderId: intent.holderId,
    capacityBindingSha256: intent.capacityBindingSha256, instanceSha256: intent.instanceSha256,
    hostAttestationSha256: intent.hostAttestationSha256,
    loginOid: normalized.loginOid, sessionPid: normalized.sessionPid, serverStart: normalized.serverStart,
    backendStart: normalized.backendStart, observedAt, validFrom: new Date(now).toISOString(), validUntil,
    osCommit: intent.osCommit, worldCommit: intent.worldCommit, priorLoginRunId: intent.priorLoginRunId,
    priorLoginManifestSha256: intent.priorLoginManifestSha256, approvalManifestSha256: reviewed.intentSha256,
  };
  const ticket = reviewTicketManifest(manifest, now);
  return Object.freeze({ classification: "SOURCE_ONLY_INTENT_AND_SESSION_BINDING", intentSha256: reviewed.intentSha256,
    journalSha256: normalized.journalSha256, manifest: Object.freeze(manifest), manifestSha256: ticket.manifestSha256,
    nativeApprovalVerified: false, hostProvenanceVerified: false, canIssue: false, canRegister: false, canStart: false });
}
