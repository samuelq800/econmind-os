import {reviewFirstEpochInstallChain} from './preopen-epoch-install-chain-review.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifyEpochRecoveryNativeRun,verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {openWriterHandoff} from './preopen-ticket-encrypted-handoff-review.mjs';
import {validateEpochEnvelope,renderEpochIssueReview} from './preopen-epoch-native-issuer-review.mjs';
const REPO='samuelq800/econmind-os',REPO_ID=1308370230,DISPATCHER=134145263,ENV=29683682828;
const WF='.github/workflows/release-world-v2-schema.yml';
const title=d=>'Season 1 native PREOPEN epoch issuance '+d;
const fail=c=>{throw Error('PREOPEN_EPOCH_NATIVE_GATE_'+c)};
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x)&&Number.isSafeInteger(Number(x));
const same=(a,b)=>a===b;
// Pure review: evidence must ultimately be collected by the native authenticated runner.
// A passing result is not a credential, an installed-schema receipt or a write permit.
export function reviewEpochProtectedRun(envelope,claimed,context,evidence,now=Date.now()){
 return reviewRun(envelope,claimed,context,evidence,now,null);
}
// Recovery approves an outer, canonical B+C+predecessor manifest. The native
// ticket still carries the original V2 intent digest, never the outer digest.
export function reviewExpiredEpochProtectedRun(envelope,claimed,context,evidence,manifest,now=Date.now()){
 if(!/^[a-f0-9]{64}$/.test(manifest??'')||envelope?.intent?.authorityEpoch!=='1'||!envelope.intent.priorUnregisteredAttemptRef)fail('RECOVERY_ONLY');
 return reviewRun(envelope,claimed,context,evidence,now,manifest);
}
function reviewRun(envelope,claimed,context,evidence,now,recovery){
 const path=recovery?'.github/workflows/recover-preopen-epoch1.yml':WF;
 const verify=recovery?verifyEpochRecoveryNativeRun:verifySeason1NativeRun;
 const v=validateEpochEnvelope(envelope,claimed,now),i=envelope.intent;
 const {run,priorLogin,priorLoginApprovals,approvals,environment,branchPolicies}=evidence??{};
 if(context?.repository!==REPO||context.ref!=='refs/heads/main'||context.event!=='workflow_dispatch'||
    context.attempt!=='1'||context.sha!==i.osCommit||context.actorId!==String(DISPATCHER)||
    context.workflowRef!==REPO+'/'+path+'@refs/heads/main'||
    context.job!=='season1-native-epoch-protected'||!id(context.runId)||
    [i.priorLoginRunId,i.priorNativeRunId,i.priorUnregisteredAttemptRunId].includes(context.runId)||
    context.osCheckout!==i.osCommit||context.worldCheckout!==i.worldCommit||
    evidence.osMain!==i.osCommit||evidence.worldMain!==i.worldCommit||
    !same(context.runId,String(run?.id)))
  fail('EXACT_CONTEXT');
 const protection=validateProtection(environment,branchPolicies,{environmentId:ENV});
 if(context.preflightProtection!==protection)fail('PROTECTION_DRIFT');
 verify({osCommit:i.osCommit,dispatcherId:DISPATCHER,workflowPath:path},
   {run,mainCommit:evidence.osMain});
 const digest=recovery??v.intentSha256;
 verifySeason1NativeApproval({authorizedManifestSha256:digest},{run,approvals},digest,recovery?'Season 1 PREOPEN epoch1 recovery '+digest:title(digest));
 if(String(priorLogin?.id)!==i.priorLoginRunId||priorLogin.status!=='completed'||priorLogin.conclusion!=='success'||
   priorLogin.run_attempt!==1||priorLogin.path!==WF||priorLogin.head_branch!=='main'||priorLogin.event!=='workflow_dispatch'||
   priorLogin.repository?.id!==REPO_ID||priorLogin.head_repository?.id!==REPO_ID||
   priorLogin.actor?.id!==DISPATCHER||priorLogin.triggering_actor?.id!==DISPATCHER)fail('PRIOR_NATIVE_LOGIN');
 verifySeason1NativeApproval({authorizedManifestSha256:i.priorLoginManifestSha256},{run:priorLogin,approvals:priorLoginApprovals},
   i.priorLoginManifestSha256,'Season 1 native PREOPEN machine login enrollment '+i.priorLoginManifestSha256);
 // Virgin first issuance is different from an expired attempt or a later registered epoch.
 // Never accept an empty catalog assertion as a substitute for the independent, ordered installations.
 let firstEpochInstallChain=null;
 if(i.authorityEpoch==='1'&&i.priorUnregisteredAttemptRef===null){
  const b=evidence.firstEpochInstallBinding;
  if(b?.issuerRunId!==context.runId||b.issuerOsCommit!==i.osCommit||b.issuerWorldCommit!==i.worldCommit)fail('FIRST_INSTALL_CHAIN_BINDING');
  firstEpochInstallChain=reviewFirstEpochInstallChain(b,evidence.firstEpochInstallEvidence,now);
 }
 return Object.freeze({intentSha256:v.intentSha256,hostKeySha256:v.hostKeySha256,protection,firstEpochInstallChain,classification:'NATIVE_RUN_EVIDENCE_REVIEW_ONLY',canIssue:false,canRegister:false,canStart:false});
}
export function reviewEpochSignedProtectedHandoff(envelope,claimed,context,evidence,handoff,snapshot,candidateSql,consumed,now=Date.now()){
 const g=reviewEpochProtectedRun(envelope,claimed,context,evidence,now);
 if(handoff?.challenge?.runId!==context.runId||handoff.challenge.intentSha256!==g.intentSha256||
    handoff.challenge.hostKeySha256!==g.hostKeySha256)fail('HANDOFF_BINDING');
 const observed=openWriterHandoff(handoff.raw,handoff.challenge,handoff.recipientPrivateKey,envelope.hostAttestation.hostPublicKey,consumed,now);
 const rendered=renderEpochIssueReview(envelope,claimed,observed.journal,observed.observedAt,snapshot,context.runId,candidateSql,now);
 return Object.freeze({classification:'PROTECTED_RUN_SIGNED_HANDOFF_REVIEW_ONLY',intentSha256:g.intentSha256,
   challengeSha256:observed.challengeSha256,protection:g.protection,firstEpochInstallChain:g.firstEpochInstallChain,rendered,canIssue:false,canRegister:false,canStart:false});
}
