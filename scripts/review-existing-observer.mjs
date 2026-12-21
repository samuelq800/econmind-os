// Offline only. No dispatch, signing, database client or executable release object.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { deriveObserverInstallBinding } from "./season1-h0-observer.mjs";
import { forward490Canonical } from "./season1-490-forward.mjs";

const hash = value => createHash("sha256").update(value).digest("hex");
const compilerSha256 = "fa0a3e47a4ac8fd05f64beaacc55830d81145997ae36b1ca063f3a968cf763ae";
const worldMerge = "752f4cf46ed5edcb9cf4ecfb74fdd2a79fd5023b";
const ledger = "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
function requireInput(ok) {
  if (!ok) throw Error("EXISTING_OBSERVER_REVIEW_INPUT");
}

// Trusted local checkout only. The World compiler pins all nine SQL inputs.
export async function reviewExistingObserver(root, owner, policy, observation, now = Date.now()) {
  const {before, blocked, expires, witnessPolicySha256} = policy;
  const target = owner.targetSha256;
  const registrar = owner.registrarOid;
  const observed = Date.parse(observation.observedAt);
  requireInput([before, blocked, target, witnessPolicySha256, owner.approvedInstallerRunSha256]
    .every(x => typeof x === "string" && /^[0-9a-f]{64}$/u.test(x)));
  requireInput(before !== blocked && Number.isSafeInteger(now) &&
    Date.parse(expires) > now && observed <= now && now - observed < 60000 &&
    observation.state === "EXISTING_CATALOG_PREFLIGHT_ONLY" &&
    observation.before === before && observation.targetSha256 === target &&
    observation.ledger === ledger);
  const binding = deriveObserverInstallBinding(owner);
  requireInput(binding === owner.observerBindingSha256);
  const url = pathToFileURL(resolve(root, "scripts/season1-existing-h0.mjs"));
  requireInput(hash(await readFile(url)) === compilerSha256);
  const {reviewObserverProgram} = await import(url.href);
  const program = reviewObserverProgram({before, blocked, target, binding, registrar, expires});
  const body = Object.freeze({
    purpose: "EXISTING_OBSERVER_REVIEW_ONLY", worldMerge, compilerSha256,
    predecessor: owner.reviewedWorldMerge, predecessorScope: owner.sourceScopeSha256,
    before, blocked, target, binding, registrar, expires, ledger, witnessPolicySha256,
    ticket: owner.installTicketId, run: owner.approvedInstallerRunSha256,
    programSha256: hash(program)
  });
  return Object.freeze({body, reviewSha256: hash("EconMindOS/existing-observer-review/v1\n" +
    forward490Canonical(body))});
}
