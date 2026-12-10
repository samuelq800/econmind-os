/** Candidate only: verifies GitHub Actions OIDC without initiating a release. */
import { createPublicKey, verify } from "node:crypto";

export const actionsIssuer = "https://token.actions.githubusercontent.com";
const jwksUrl = actionsIssuer + "/.well-known/jwks";
const repo = "samuelq800/econmind-os";
const workflow = repo + "/.github/workflows/release-world-v2-schema.yml@refs/heads/main";
const positive = /^[1-9][0-9]{0,17}$/u;
const hex40 = /^[a-f0-9]{40}$/u;
const base64 = /^[A-Za-z0-9_-]+$/u;
const keyId = /^[A-Za-z0-9_.-]{1,128}$/u;
const fail = () => new Error("SEASON1_H0_WITNESS_ACTIONS_IDENTITY_DENIED");

function decode(segment) {
  if (!base64.test(segment ?? "")) throw fail();
  const out = Buffer.from(segment, "base64url");
  if (out.toString("base64url") !== segment) throw fail();
  return out;
}
function object(segment, max) {
  const decoded = decode(segment);
  if (decoded.length > max) throw fail();
  const value = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(decoded));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw fail();
  return value;
}

/** Expose only the hard-coded issuer's HTTPS JWKS. No JWT URL selects a key. */
export async function fetchActionsJwks(request = globalThis.fetch) {
  const response = await request(jwksUrl, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { accept: "application/json" },
  });
  if (response.status !== 200 || !response.body ||
      Number(response.headers.get("content-length")) > 65536) throw fail();
  const chunks = [];
  let size = 0;
  for await (const value of response.body) {
    size += value.byteLength;
    if (size > 65536) throw fail();
    chunks.push(Buffer.from(value));
  }
  return JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(Buffer.concat(chunks)));
}

/** Build from reviewed subject/environment and an independently verified
 * enrolled run & observer-protected check-run ID. Never derive pins from JWT. */
export function createSeason1WitnessActionsAuth({
  enrollment,
  readJwks = fetchActionsJwks,
  now = Date.now,
}) {
  const pin = Object.freeze({ ...enrollment });
  if (
    typeof readJwks !== "function" || typeof now !== "function" ||
    typeof pin.audience !== "string" || !pin.audience || pin.audience.length > 512 ||
    typeof pin.subject !== "string" || !pin.subject || pin.subject.length > 1024 ||
    typeof pin.environmentNodeId !== "string" || !pin.environmentNodeId ||
    !positive.test(pin.runId ?? "") || !positive.test(pin.checkRunId ?? "") ||
    !hex40.test(pin.sha ?? "") || !Number.isSafeInteger(pin.dispatcherId) ||
    pin.dispatcherId <= 0 || pin.dispatcherId === 258837680
  ) throw fail();
  return async function authenticateActions(authorization, audience) {
    try {
      if (typeof authorization !== "string" || authorization.length > 8192 ||
          audience !== pin.audience || !authorization.startsWith("Bearer ")) throw fail();
      const parts = authorization.slice(7).split(".");
      if (parts.length !== 3) throw fail();
      const [h, p, s] = parts;
      const header = object(h, 512);
      if (
        header.alg !== "RS256" || !keyId.test(header.kid ?? "") ||
        (header.typ !== undefined && header.typ !== "JWT") ||
        Object.keys(header).some(k => !["alg","kid","typ"].includes(k))
      ) throw fail();
      const body = object(p, 6000);
      const signature = decode(s);
      if (signature.length < 256 || signature.length > 512) throw fail();
      const jwks = await readJwks();
      if (!Array.isArray(jwks?.keys) || !jwks.keys.length || jwks.keys.length > 32) throw fail();
      const matches = jwks.keys.filter(j => j?.kid === header.kid);
      if (matches.length !== 1) throw fail();
      const key = matches[0];
      if (key.kty !== "RSA" || key.d !== undefined || (key.use !== undefined && key.use !== "sig") ||
          (key.alg !== undefined && key.alg !== "RS256")) throw fail();
      const publicKey = createPublicKey({key,format:"jwk"});
      const bits = publicKey.asymmetricKeyDetails?.modulusLength;
      if (publicKey.asymmetricKeyType !== "rsa" || !Number.isInteger(bits) ||
          bits < 2048 || bits > 4096 ||
          !verify("RSA-SHA256", Buffer.from(h+"."+p), publicKey, signature)) throw fail();
      const time = Math.floor(now()/1000);
      if (
        !Number.isSafeInteger(time) ||
        ![body.exp,body.nbf,body.iat].every(Number.isSafeInteger) ||
        body.nbf > time || body.iat > time || body.exp <= time ||
        body.iat >= body.exp || body.exp - body.iat > 600 ||
        body.iss !== actionsIssuer || body.aud !== pin.audience || body.sub !== pin.subject ||
        body.repository !== repo || body.repository_id !== "1308370230" ||
        body.repository_owner_id !== "258837680" || body.ref !== "refs/heads/main" ||
        body.ref_type !== "branch" || body.workflow_ref !== workflow ||
        body.workflow_sha !== pin.sha || body.sha !== pin.sha ||
        body.event_name !== "workflow_dispatch" || body.runner_environment !== "github-hosted" ||
        body.environment !== "supabase-production" ||
        body.environment_node_id !== pin.environmentNodeId ||
        body.run_id !== pin.runId || body.run_attempt !== "1" ||
        body.check_run_id !== pin.checkRunId || body.actor_id !== String(pin.dispatcherId)
      ) throw fail();

      return Object.freeze({
        repo, repositoryId: Number(body.repository_id), workflowRef: body.workflow_ref,
        ref: body.ref, event: body.event_name, environment: body.environment,
        audience: body.aud, attempt: Number(body.run_attempt), runId: body.run_id,
        sha: body.sha, dispatcherId: Number(body.actor_id), checkRunId: body.check_run_id,
      });
    } catch { throw fail(); }
  };
}
