import { createHash } from "node:crypto";
import { renderTicketReview } from "./preopen-ticket-native-review.mjs";

// Original, installed PREOPEN owner migration, reviewed independently.
// This module renders a rollback-only transaction specimen, not a publisher.
// It deliberately keeps the original leading REVIEW_ONLY sentinel. A separate
// protected native executor must authenticate the intent and live observation.
const SOURCE_SHA = "b7af2d0822516242e8f0b252725172fffc3a8dd50e83274a7115040fd958a594";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const fail = reason => { throw Error("PREOPEN_ISSUER_TRANSACTION_" + reason); };
function exactFragment(text, from, through) {
  const begin = text.indexOf(from), end = text.indexOf(through, begin);
  if (begin < 0 || end < 0 || text.indexOf(from, begin+from.length) !== -1 ||
      text.indexOf(through,end+through.length) !== -1) fail("SOURCE_MARKER");
  return text.slice(begin, end+through.length);
}
function replaceOnce(text, old, replacement) {
  if (text.split(old).length !== 2) fail("REVIEW_MARKER");
  return text.replace(old, () => replacement);
}
const q = value => "'" + String(value).replaceAll("'", "''") + "'";
export function renderIssuerTransactionReview(manifest, original, now = Date.now()) {
  if (typeof original !== "string" || digest(original) !== SOURCE_SHA) fail("SOURCE_DIGEST");
  const review = renderTicketReview(manifest, now);
  // Borrow only the exact original ACL baseline/restoration, never schema
  // creation, never helper definitions, never CREATE schema privilege grants.
  const baseline = exactFragment(original, "do $owner_baseline$", "end $owner_baseline$;");
  const restored = exactFragment(original, "do $owner_restored$", "end $owner_restored$;");
  const grant = exactFragment(original,
    "grant world_v2_admission_owner,world_v2_finance_budget_source_owner to postgres",
    "with admin false, inherit false, set true granted by postgres;");
  const revoke = "revoke world_v2_admission_owner,world_v2_finance_budget_source_owner from postgres granted by postgres;";
  if (original.split(revoke).length !== 2) fail("SOURCE_REVOKE");
  const world = q(manifest.worldId), admission = q(manifest.admissionRef), capacity = q(manifest.capacityBindingSha256);
  // Existing SECURITY DEFINER functions owned by the original business owners
  // themselves acquire their immutable originals FOR SHARE, matching revokers'
  // original FOR UPDATE. Hold both row locks through the transaction end.
  const ownerLocks = [
    "lock table world_v2.world_head in share row exclusive mode;",
    baseline, grant,
    "set local role world_v2_admission_owner;",
    `do $issuer_admission$ begin
      if current_user <> 'world_v2_admission_owner' or session_user <> 'postgres'
        or world_v2.preopen_admission_scope(${world},${admission},true) is not true
      then raise exception 'PREOPEN_ISSUER_ADMISSION_LOCK_REQUIRED'; end if;
    end $issuer_admission$;`,
    "reset role;",
    "set local role world_v2_finance_budget_source_owner;",
    `do $issuer_capacity$ begin
      if current_user <> 'world_v2_finance_budget_source_owner' or session_user <> 'postgres'
        or world_v2.preopen_capacity_scope(${world},${admission},${capacity},true) is not true
      then raise exception 'PREOPEN_ISSUER_CAPACITY_LOCK_REQUIRED'; end if;
    end $issuer_capacity$;`,
    "reset role;", revoke, restored,
  ].join("\n");
  let sql = replaceOnce(review.sql, "lock table world_v2.preopen_ticket in share row exclusive mode;",
    "lock table world_v2.preopen_ticket in share row exclusive mode;\n" + ownerLocks);
  sql = replaceOnce(sql, "  raise exception 'REVIEW_ONLY_OWNER_REVOCATION_LOCKS_UNBOUND';",
    "  -- Original owner locks were acquired and their role graph restored before this insert.");
  if (!sql.includes("raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_TICKET'") ||
      !sql.trimEnd().endsWith("rollback;") || /\bcommit\s*;/i.test(sql) ||
      /grant create on schema/i.test(sql) ||
      sql.indexOf("end $owner_restored$;") > sql.indexOf("insert into world_v2.preopen_ticket")) fail("SAFETY");
  return Object.freeze({ classification:"ROLLBACK_ONLY_OWNER_LOCK_TRANSACTION_REVIEW",
    manifestSha256:review.manifestSha256, originalSha256:SOURCE_SHA, sql, reviewSqlSha256:digest(sql),
    canIssue:false, canRegister:false, canStart:false });
}
export { SOURCE_SHA };
