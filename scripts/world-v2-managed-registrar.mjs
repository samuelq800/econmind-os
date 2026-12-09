/** Conditional transport for a reviewed protected host. No production
 * enrollment, environment lookup, CLI or default network client is provided.
 */
import { createHash, createPublicKey, verify } from "node:crypto";
import { forward490Canonical } from "./season1-490-forward.mjs";
import { season1SimulationSource as fixed } from "./world-v2-season1-490-install-review.mjs";

export const managedCredentialDomain =
  "EconMindOS/season1-490-management-credential/v1\n";
export const h0ManagedCredentialDomain =
  "EconMindOS/season1-h0-management-credential/v1\n";

export const h0ObserverOwnerCredentialDomain =
  "EconMindOS/season1-h0-observer-owner-credential/v1\n";

const profiles = Object.freeze({
  "h0-observer-owner": {
    schemaVersion: "season1-h0-observer-owner-credential-v1",
    domain: h0ObserverOwnerCredentialDomain,
    boundClaims: (claims) => ({
      purpose: "PROVISION_ONLY_FIXED_H0_OBSERVER",
      protection: claims.protection,
      approvedInstallerRunSha256: claims.approvedInstallerRunSha256,
      registrarOid: claims.registrarOid,
      ownerBypassRls: true,
      systemFingerprintDelegable: false,
    }),
  },
  "forward-490": {
    schemaVersion: "season1-490-management-credential-v1",
    domain: managedCredentialDomain,
    boundClaims: () => ({}),
  },
  "h0-enrollment": {
    schemaVersion: "season1-h0-management-credential-v1",
    domain: h0ManagedCredentialDomain,
    boundClaims: (claims) => ({
      purpose: "ENROLL_FIXED_SEASON1_H0_EXECUTE_ONLY",
      protection: claims.protection,
      writerBindingSha256: claims.writerBindingSha256,
      readerBindingSha256: claims.readerBindingSha256,
      approvedRegistrarRunSha256: claims.approvedRegistrarRunSha256,
    }),
  },
});

const targetUrl = `https://api.supabase.com/v1/projects/${fixed.projectRef}/database/query`;
const sha = /^[a-f0-9]{64}$/u;
const safeId = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/u;
const seconds = 1000;
const maxCredentialAge = 15 * 60 * seconds;
const requireProof = (condition, code) => {
  if (!condition) throw new Error("SEASON1_490_MANAGED_" + code);
};
const digest = (value) => createHash("sha256").update(value).digest("hex");
const utc = (value) =>
  typeof value === "string" &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;

export function requireManagedRegistrarPolicy(
  managed,
  registration,
  issuerPublicKeyPem,
) {
  const policy = managed?.policy;
  requireProof(
    policy?.projectRef === fixed.projectRef &&
      policy?.database === fixed.database &&
      policy?.endpoint === targetUrl &&
      policy?.registrarLogin === "postgres" &&
      safeId.test(policy?.principalId ?? "") &&
      safeId.test(policy?.credentialRef ?? "") &&
      sha.test(policy?.databaseSessionEvidenceSha256 ?? "") &&
      typeof policy?.attestorPublicKeyPem === "string" &&
      digest(forward490Canonical(policy)) ===
        registration?.executorPolicySha256,
    "TRANSPORT_NOT_REGISTERED",
  );
  const attestor = createPublicKey(policy.attestorPublicKeyPem);
  requireProof(
    attestor.asymmetricKeyType === "ed25519" &&
      typeof issuerPublicKeyPem === "string" &&
      !attestor.equals(createPublicKey(issuerPublicKeyPem)),
    "ATTESTOR_UNVERIFIED",
  );

  return { policy, attestor };
}

/** One submission to the fixed project. The caller must verify operation-specific native,
 * source and independent database evidence before calling either method. */
export function createManagedRegistrarSubmission({
  purpose,
  managed,
  registration,
  issuerPublicKeyPem,
  authorizationExpiresAt,
  acquireCredential,
  request,
}) {
  const profile = Object.hasOwn(profiles, purpose) ? profiles[purpose] : null;
  const { policy, attestor } = requireManagedRegistrarPolicy(
    managed,
    registration,
    issuerPublicKeyPem,
  );
  requireProof(
    profile &&
      typeof acquireCredential === "function" &&
      typeof request === "function",
    "TRANSPORT_NOT_REGISTERED",
  );
  let bearer;
  let expiresAt;
  let approvedClaims;
  let attempted = false;
  return {
    async authorize(claims) {
      requireProof(!attempted && !approvedClaims, "SUBMISSION_NOT_AUTHORIZED");
      let credential;
      try {
        credential = await acquireCredential(policy.credentialRef);
      } catch {
        throw new Error("SEASON1_490_MANAGED_CREDENTIAL_UNAVAILABLE");
      }
      const evidence = credential?.evidence;
      const token = credential?.bearer;
      const expected = {
        schemaVersion: profile.schemaVersion,
        ...profile.boundClaims(claims),
        projectRefs: [fixed.projectRef],
        scopes: ["database_write"],
        principalId: policy.principalId,
        credentialRef: policy.credentialRef,
        databaseSessionEvidenceSha256: policy.databaseSessionEvidenceSha256,
        registrarLogin: policy.registrarLogin,
        sessionRoleReset: true,
        superuser: false,
        topLevelTransactionVerified: true,
        runId: claims.runId,
        runAttempt: claims.runAttempt,
        targetSha256: claims.targetSha256,
        manifestSha256: claims.manifestSha256,
        programSha256: claims.programSha256,
        issuedAt: evidence?.issuedAt,
        expiresAt: evidence?.expiresAt,
      };
      const now = Date.now();
      requireProof(
        evidence &&
          typeof token === "string" &&
          /^sbp_fc[A-Za-z0-9_-]{16,512}$/u.test(token) &&
          utc(expected.issuedAt) &&
          utc(expected.expiresAt) &&
          Date.parse(expected.issuedAt) <= now &&
          now < Date.parse(expected.expiresAt) &&
          Date.parse(expected.expiresAt) - Date.parse(expected.issuedAt) <=
            maxCredentialAge &&
          Date.parse(expected.expiresAt) <=
            Date.parse(authorizationExpiresAt) &&
          forward490Canonical(evidence) === forward490Canonical(expected),
        "CREDENTIAL_EVIDENCE_UNVERIFIED",
      );
      const sig = Buffer.from(
        typeof credential.signature === "string" ? credential.signature : "",
        "base64url",
      );
      // Binding the opaque value prevents substituting an unrelated token
      // with the same labels. Neither the bearer nor its digest is emitted.
      requireProof(
        sig.length === 64 &&
          sig.toString("base64url") === credential.signature &&
          verify(
            null,
            Buffer.from(
              profile.domain + forward490Canonical(expected) + "\n" + token,
            ),
            attestor,
            sig,
          ),
        "CREDENTIAL_ATTESTATION_UNVERIFIED",
      );
      bearer = token;
      expiresAt = Date.parse(expected.expiresAt);
      approvedClaims = claims;
    },
    async submit({ program, claims }) {
      requireProof(
        !attempted &&
          bearer &&
          claims === approvedClaims &&
          Date.now() < expiresAt &&
          digest(program) === claims.programSha256,
        "SUBMISSION_NOT_AUTHORIZED",
      );
      attempted = true;
      const token = bearer;
      bearer = undefined;
      try {
        const response = await request(targetUrl, {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query: program, read_only: false }),
          redirect: "error",
          signal: AbortSignal.timeout(60000),
        });
        requireProof(response?.status === 201, "SUBMISSION_OUTCOME_UNKNOWN");
      } catch {
        // No response body or SDK error is allowed into the job log.
        throw new Error("SEASON1_490_MANAGED_SUBMISSION_OUTCOME_UNKNOWN");
      }
    },
    clear() {
      bearer = undefined;
    },
  };
}
