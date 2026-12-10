/** Recovery glue for review only. No archive writer, network transport, or
 * production registration. The host supplies authenticated private storage. */
import { createHash } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { season1H0ObserverWorldSource as world } from "./season1-490-verified-world-source.mjs";
import { validObserverTicketId } from "./season1-h0-observer.mjs";
import {
  describeIndependentObserverReader,
  runIndependentObserverReconcile,
} from "./season1-h0-observer-independent-reconcile.mjs";

const schema = "season1-h0-observer-private-recovery-index-v1";
const maxBytes = 1024 * 1024;
const domain = "EconMindOS/H0ObserverPrivateRecovery/v1\n";
const digest = (v) => createHash("sha256").update(v).digest("hex");
const sha = (x) => typeof x === "string" && /^[a-f0-9]{64}$/u.test(x);
const worldRoute = /^\/repos\/samuelq800\/econmind-os-world-simulation\/[A-Za-z0-9_./?=,&+-]+$/u;
const validWorldRoute = (route) => worldRoute.test(route) &&
  route.split("?")[0].split("/").every((part)=>part !== "." && part !== "..");
const unknown = () => ({ installation: "UNKNOWN" });
const requireFact = (ok) => {
  if (!ok) throw Error("SEASON1_OBSERVER_PRIVATE_ARCHIVE_UNVERIFIED");
};
const exact = (obj, fields) => obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).length === fields.length && fields.every((field)=>Object.hasOwn(obj,field));
const nesting = (value, depth = 0) => {
  if (depth > 40) return false;
  if (value === null || typeof value !== "object") return true;
  return Object.entries(value).every(([k,v]) =>
    !/^(?:password|pgpassword|verifier|scramVerifier|secret|authorization|bearer|accessToken|refreshToken|credential|clientSecret|privateKey|cookie)$/iu.test(k) &&
    nesting(v, depth + 1));
};
const validateRef = (ref) => {
  requireFact(exact(ref,["objectId","sha256"]) && sha(ref.objectId) && sha(ref.sha256));
  return Object.freeze({objectId:ref.objectId, sha256:ref.sha256});
};

/** Inputs are metadata only. Refs address sealed, encrypted, immutable private
 * objects, not URLs, inline captures, presigned links, or credential refs. */
export function describeObserverRecoveryArchive(input) {
  const fields=["schema","ticketId","runSha256","manifestSha256","nativeApprovalSha256",
    "readerDescriptorSha256","worldMerge","worldScopeSha256","targetSha256","originalRef","worldRef"];
  requireFact(exact(input,fields) && input.schema === schema &&
    validObserverTicketId(input.ticketId) && input.worldMerge === world.merge &&
    [input.runSha256,input.manifestSha256,input.nativeApprovalSha256,input.readerDescriptorSha256,
      input.worldScopeSha256,input.targetSha256].every(sha));
  const originalRef=validateRef(input.originalRef), worldRef=validateRef(input.worldRef);
  requireFact(originalRef.objectId!==worldRef.objectId && originalRef.sha256!==worldRef.sha256);
  const index=Object.freeze({...input,originalRef,worldRef});
  return Object.freeze({index, sha256:digest(domain+canonical(index))});
}

async function openObject(readPrivateArchiveObject, kind, ref) {
  const value=await readPrivateArchiveObject(Object.freeze({kind,...ref}));
  requireFact(Buffer.isBuffer(value) && value.length > 0 && value.length <= maxBytes);
  const bytes=Buffer.from(value);
  requireFact(digest(bytes)===ref.sha256);
  const result=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  requireFact(nesting(result));
  return result;
}

/** expectedIndexSha256, expectedTicketId and expectedReaderSha256 are pinned
 * by the authenticated private enrollment/ledger envelope, never supplied by
 * a public report. Original consumer still verifies history at consumedAt. */
export async function resumeObserverFromPrivateArchive({
  index, expectedIndexSha256, expectedTicketId, expectedReaderSha256,
  readerRegistration, readPrivateArchiveObject, readConsumed, openReadOnlyObserver,
}) {
  try {
    const pinned=describeObserverRecoveryArchive(index);
    requireFact(sha(expectedIndexSha256) && pinned.sha256===expectedIndexSha256 &&
      validObserverTicketId(expectedTicketId) && pinned.index.ticketId===expectedTicketId &&
      sha(expectedReaderSha256) && pinned.index.readerDescriptorSha256===expectedReaderSha256 &&
      describeIndependentObserverReader(readerRegistration)===expectedReaderSha256 &&
      typeof readPrivateArchiveObject==="function" && typeof readConsumed==="function" &&
      typeof openReadOnlyObserver==="function");
    const reader=structuredClone(readerRegistration);
    const original=await openObject(readPrivateArchiveObject,"authorized-original",pinned.index.originalRef);
    const evidence=await openObject(readPrivateArchiveObject,"reviewed-world-evidence",pinned.index.worldRef);
    requireFact(exact(original,["registration","os","signed","templateBase64"]) &&
      exact(evidence,["responses"]) && evidence.responses &&
      typeof evidence.responses==="object" && !Array.isArray(evidence.responses) &&
      Object.keys(evidence.responses).every(validWorldRoute) &&
      typeof original.templateBase64==="string");
    const scoped=original.registration?.observerOwner;
    requireFact(scoped?.installTicketId===pinned.index.ticketId &&
      scoped.approvedInstallerRunSha256===pinned.index.runSha256 &&
      scoped.reviewedWorldMerge===pinned.index.worldMerge &&
      scoped.sourceScopeSha256===pinned.index.worldScopeSha256 &&
      scoped.targetSha256===pinned.index.targetSha256);
    const template=Buffer.from(original.templateBase64,"base64");
    requireFact(template.length>0 && template.toString("base64")===original.templateBase64);
    return await runIndependentObserverReconcile({
      original:{registration:original.registration,os:original.os,signed:original.signed,template},
      expectedTicketId,expectedReaderSha256,readerRegistration:reader,
      readConsumed:async (id)=>{
        requireFact(id===expectedTicketId);
        const claim=await readConsumed(id);
        requireFact(claim?.installTicketId===expectedTicketId &&
          claim?.runSha256===pinned.index.runSha256 &&
          claim?.manifestSha256===pinned.index.manifestSha256 &&
          claim?.nativeApprovalSha256===pinned.index.nativeApprovalSha256);
        return claim;
      },
      getWorldEvidence:async (route)=>{
        requireFact(validWorldRoute(route) &&
          Object.hasOwn(evidence.responses,route));
        return structuredClone(evidence.responses[route]);
      },
      openReadOnlyObserver,
    });
  } catch { return unknown(); }
}
