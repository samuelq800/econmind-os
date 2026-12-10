/** Non-secret broker evidence for Stage-0 preflight, not an approval service.
 * The caller must fetch an envelope from a reviewed broker and supply its
 * pinned public key and actual native GitHub metadata. No fetch or SQL here.
 */
import { createPublicKey, verify } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { verifySeason1NativeRun } from "./world-v2-season1-490-install-review.mjs";
import {
  observerOwnerRunSha256,
  observerPrerequisiteIntent,
} from "./season1-h0-observer-approval.mjs";

const fail = () => Error("SEASON1_STAGE0_PREFLIGHT_EVIDENCE_UNVERIFIED");
const action = "PROVISION_FIXED_H0_OBSERVER";
const environmentId = 29683682828;
const iso = (d) => new Date(d).toISOString();

export function stage0BrokerEvidenceBytes(body) {
  return Buffer.from(
    "EconMindOS/season1-stage0-broker-preflight/v1\n" + canonical(body),
  );
}

export function verifyStage0BrokerEvidence({
  envelope,
  brokerPublicKeyPem,
  brokerPolicySha256,
  registration,
  os,
  protection,
  now = Date.now(),
}) {
  try {
    const run = os.run;
    verifySeason1NativeRun(registration, os);
    const { body, signature } = envelope;
    const expiry = Date.parse(body.expiresAt);
    const issued = Date.parse(body.issuedAt);
    const created = Date.parse(run.created_at);
    const key = createPublicKey(brokerPublicKeyPem);
    const sig = Buffer.from(signature, "base64url");
    const scopedRegistration = {
      ...registration,
      observerOwner: {
        ...registration.observerOwner,
        installTicketId: body.installTicketId,
      },
    };
    const intentSha256 = observerPrerequisiteIntent(
      scopedRegistration,
      body.expiresAt,
      protection,
    );
    const runSha256 = observerOwnerRunSha256(registration, os, protection);
    const expected = {
      operation: action,
      repositoryId: run.repository.id,
      workflowPath: registration.workflowPath,
      environmentId,
      runId: run.id,
      runAttempt: 1,
      dispatcherId: registration.dispatcherId,
      osCommit: registration.osCommit,
      brokerPolicySha256,
      installTicketId: body.installTicketId,
      intentSha256,
      runSha256,
      issuedAt: body.issuedAt,
      expiresAt: body.expiresAt,
    };
    if (
      !/^[a-f0-9]{64}$/u.test(brokerPolicySha256 ?? "") ||
      key.asymmetricKeyType !== "ed25519" ||
      key.equals(
        createPublicKey(registration.observerOwner.issuerPublicKeyPem),
      ) ||
      sig.length !== 64 ||
      sig.toString("base64url") !== signature ||
      ![created, issued, expiry, now].every(Number.isFinite) ||
      iso(issued) !== body.issuedAt ||
      iso(expiry) !== body.expiresAt ||
      created > issued ||
      issued > now ||
      now >= expiry ||
      expiry - created > 15 * 60 * 1000 ||
      registration.authorizedManifestSha256 !== intentSha256 ||
      run.display_title !==
        "Season 1 H0 observer installation " + intentSha256 ||
      canonical(body) !== canonical(expected) ||
      !verify(null, stage0BrokerEvidenceBytes(body), key, sig)
    )
      throw fail();
    return Object.freeze({
      dispatch: Object.freeze({
        operation: action,
        intentSha256,
        osCommit: registration.osCommit,
        dispatcherId: registration.dispatcherId,
        installTicketId: body.installTicketId,
        expiresAt: body.expiresAt,
      }),
      assignment: Object.freeze({
        installTicketId: body.installTicketId,
        runSha256,
        intentSha256,
      }),
    });
  } catch {
    throw fail();
  }
}
