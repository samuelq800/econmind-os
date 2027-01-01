// Source-only exact native successor authority review. No workflow or writer.
// The separate successor action must independently collect GitHub/context,
// host original signature and live DB observations using the existing protected
// transport, then call this verifier. Caller JSON by itself is not authority.
import {createHash} from 'node:crypto';
import {validateDispatch,parse,history} from './evidence.mjs';
import {fixed} from '../preopen-ticket-native-review.mjs';
import {canonical} from '../season1-dual-admin-atomic-import.mjs';
import {verifySeason1NativeApproval} from '../world-v2-season1-490-install-review.mjs';
import {validateProtection} from '../check-world-v2-season1-install-protection.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=x=>{if(!x)throw Error('SUCCESSOR_NATIVE_AUTHORITY_HOLD')};
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x);
const h=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join('|')===[...keys].sort().join('|');
const path='.github/workflows/recover-consumed-preopen-claim-successor.yml';
const repo='samuelq800/econmind-os';
export function validateSuccessorOuter(raw,approved,now=Date.now()) {
 need(typeof raw==='string'&&raw.length<=30000&&h(approved)&&sha(raw)===approved);
 const x=JSON.parse(raw);
 need(raw===canonical(x)&&exact(x,['purpose','recovery','recoverySha256','failedRun','failedJobId','failedOsCommit','failedManifest','failedLogSha256','oldArmSha256','oldReadySha256','oldClaimSha256'])&&x.purpose==='RECOVER_CONSUMED_PREOPEN_CLAIM_SUCCESSOR_NO_START'&&id(x.failedRun)&&id(x.failedJobId)&&typeof x.failedOsCommit==='string'&&/^[a-f0-9]{40}$/.test(x.failedOsCommit)&&[x.failedManifest,x.failedLogSha256,x.oldArmSha256,x.oldReadySha256,x.oldClaimSha256].every(h));
 const recovery=canonical(x.recovery), a=validateDispatch(recovery,x.recoverySha256,now);
 need(x.failedRun!==a.i.priorUnregisteredAttemptRunId&&x.failedManifest!==x.recoverySha256&&a.i.authorityEpoch==='1'&&a.i.priorUnregisteredAttemptRef);
 return Object.freeze({outer:x,approved,recovery:a,slotSha256:sha(canonical({schema:'consumed-predecessor-successor-v1',oldRun:a.i.priorUnregisteredAttemptRunId,target:fixed.targetSha256}))});
}
export function reviewNativeSuccessorAuthority(raw,approved,context,evidence,now=Date.now()){
 const s=validateSuccessorOuter(raw,approved,now),a=s.recovery,i=a.i;
 const {run,approvals,environment,branchPolicies,osMain,worldMain}=evidence;
 need(context.repository===repo&&context.ref==='refs/heads/main'&&context.event==='workflow_dispatch'&&context.attempt==='1'&&context.actorId==='134145263'&&context.workflowRef===repo+'/'+path+'@refs/heads/main'&&context.job==='season1-native-epoch-protected'&&context.sha===i.osCommit&&context.osCheckout===i.osCommit&&context.worldCheckout===i.worldCommit&&osMain===i.osCommit&&worldMain===i.worldCommit);
 need(id(context.runId)&&context.runId!==s.outer.failedRun&&context.runId!==i.priorUnregisteredAttemptRunId&&context.runId!==i.priorLoginRunId&&context.runId!==i.priorNativeRunId&&context.runId!==a.B.runId&&context.runId!==a.C.runId&&String(run.id)===context.runId&&run.status==='in_progress'&&run.run_attempt===1&&run.repository?.id===1308370230&&run.head_repository?.id===1308370230&&run.head_sha===i.osCommit&&run.head_branch==='main'&&run.event==='workflow_dispatch'&&run.path===path&&run.actor?.id===134145263&&run.triggering_actor?.id===134145263);
 // Actual environment ID is taken from the verified installed reviewed source;
 // current protection must match the exact recovery manifest and preflight.
 const protection=validateProtection(environment,branchPolicies,{environmentId:29683682828});
 need(protection===a.protection&&context.preflightProtection===protection);
 verifySeason1NativeApproval({authorizedManifestSha256:approved},{run,approvals},approved,'Season 1 consumed PREOPEN claim successor '+approved);
 return Object.freeze({classification:'SUCCESSOR_NATIVE_AUTHORITY_REVIEW_ONLY',runId:context.runId,intentSha256:a.claimed,outerSha256:approved,hostKeySha256:a.hostKeySha256,slotSha256:s.slotSha256,protection,canClaim:false,canIssue:false,canRegister:false,canStart:false});
}

// Existing prior chain collector verifies first issuance and B/C/login native
// lineage; no old-run impersonation. Use actual new run ID in its binding.
export async function collectSuccessorPriorChain(raw,approved,newRunId) {
 const s=validateSuccessorOuter(raw,approved,Date.now());
 need(id(newRunId)&&newRunId!==s.outer.failedRun);
 const a=parse(canonical(s.outer.recovery),s.outer.recoverySha256,newRunId,Date.now());
 return history(a);
}
