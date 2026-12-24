// REVIEW ONLY: independent prototype for separating a bounded, native-approved
// resident horizon from a one-shot issuer's freshness. No actual dispatch,
// authority, grant, SQL execution or recovery. Old issuer remains unchanged.
import { createHash } from "node:crypto";
import {
  reviewIssuerIntent,
  bindWriterObservation,
} from "./preopen-ticket-issuer-intent-review.mjs";
import { renderTicketReview } from "./preopen-ticket-native-review.mjs";
const sha = (s) => createHash("sha256").update(s).digest("hex");
const fail = (x) => {
  throw Error("RESIDENT_SOURCE_REVIEW_" + x);
};
const ts = (v) => {
  if (typeof v !== "string") fail("TIME");
  const n = Date.parse(v);
  if (!Number.isSafeInteger(n) || new Date(n).toISOString() !== v) fail("TIME");
  return n;
};
// Policy bounds here are synthetic test inputs, not production duration approval.
export function reviewResident(v, now, maxResidentMs) {
  if (
    !v ||
    Object.getPrototypeOf(v) !== Object.prototype ||
    Object.keys(v).sort().join(",") !== "issuerIntent,residentUntil,schema" ||
    v.schema !== "PREOPEN_RESIDENT_REVIEW_2"
  )
    fail("FIELDS");
  if (!Number.isSafeInteger(maxResidentMs) || maxResidentMs <= 0)
    fail("POLICY");
  const old = reviewIssuerIntent(v.issuerIntent, now);
  const resident = ts(v.residentUntil);
  if (
    resident <= ts(v.issuerIntent.expiresAt) ||
    resident - now > maxResidentMs
  )
    fail("RESIDENT_WINDOW");
  const canonical = JSON.stringify({
    issuerIntent: JSON.parse(old.canonical),
    residentUntil: v.residentUntil,
    schema: v.schema,
  });
  return Object.freeze({
    canonical,
    reviewDigest: sha(canonical),
    originalIntentDigest: old.intentSha256,
    canIssue: false,
    canRegister: false,
    canStart: false,
    canRecover: false,
  });
}
export function renderResidentReviewOnly(
  v,
  journal,
  observedAt,
  now,
  maxResidentMs,
) {
  const approved = reviewResident(v, now, maxResidentMs);
  const live = bindWriterObservation(v.issuerIntent, journal, observedAt, now);
  // Preserve old native review and every predicate. Replace the ticket's expiry
  // only in the inert INSERT expression, not the issuance freshness predicate.
  const original = renderTicketReview(live.manifest, now);
  const from = live.manifest.validFrom,
    short = live.manifest.validUntil;
  const needle = `0,30000,'${from}','${short}');`;
  if (original.sql.split(needle).length !== 2) fail("ORIGINAL_INSERT_SHAPE");
  const sql = original.sql.replace(
    needle,
    `0,30000,'${from}','${v.residentUntil}');`,
  );
  if (
    !sql.includes(
      `current_timepoint + interval '30 seconds' > '${short}'::timestamptz`,
    ) ||
    !sql.includes("REVIEW_ONLY_UNBOUND_PREOPEN_TICKET") ||
    !sql.includes("REVIEW_ONLY_OWNER_REVOCATION_LOCKS_UNBOUND") ||
    !sql.trimEnd().endsWith("rollback;")
  )
    fail("GUARD");
  return Object.freeze({
    ...approved,
    sql,
    sqlSha256: sha(sql),
    legacyManifestSha256: live.manifestSha256,
    reviewJournalSha256: live.journalSha256,
    issueUntil: short,
    residentUntil: v.residentUntil,
  });
}
