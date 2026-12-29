/** Pure review of the native preflight BEFORE requesting protected deployment.
 * No credentials, network calls, SQL, dispatch or issuance authority. A future
 * protected runner must independently recollect all evidence and fresh catalog. */
import {createHash} from 'node:crypto';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {validateEpochEnvelope} from './preopen-epoch-native-issuer-review.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {normalizeExactCompare} from './preopen-first-epoch-native-collector-review.mjs';
import {validateFreshFoundationManifest} from './continuous-foundation-install-plan.mjs';
import {reviewFirstEpochPriorInstallEvidence} from './preopen-epoch-install-chain-review.mjs';
const repo='samuelq800/econmind-os',workflow='.github/workflows/release-world-v2-schema.yml';
const id=/^[1-9][0-9]{0,15}$/,sha=s=>createHash('sha256').update(s).digest('hex');
const need=(v,c)=>{if(!v)throw Error('FIRST_EPOCH_NATIVE_PREFLIGHT_REVIEW_'+c)};
const fixedOwner='fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a';
export function reviewFirstEpochNativePreflight({envelope,claimed,context,binding,cEnvelope,cClaimed,evidence},now=Date.now()){
 const v=validateEpochEnvelope(envelope,claimed,now),i=envelope.intent;
 need(i.authorityEpoch==='1'&&i.priorUnregisteredAttemptRef===null&&i.expectedCandidateSqlSha256===fixedOwner,'VIRGIN_OWNER_SOURCE');
 need(context?.GITHUB_ACTIONS==='true'&&context.GITHUB_REPOSITORY===repo&&context.GITHUB_REPOSITORY_ID==='1308370230'&&context.GITHUB_REF==='refs/heads/main'&&context.GITHUB_EVENT_NAME==='workflow_dispatch'&&context.GITHUB_RUN_ATTEMPT==='1'&&context.GITHUB_ACTOR_ID==='134145263'&&context.GITHUB_JOB==='season1-native-epoch-preflight'&&context.GITHUB_SHA===i.osCommit&&context.GITHUB_WORKFLOW_SHA===i.osCommit&&context.GITHUB_WORKFLOW_REF===repo+'/'+workflow+'@refs/heads/main'&&id.test(context.GITHUB_RUN_ID??'')&&!context.SUPABASE_ACCESS_TOKEN,'NATIVE_NO_SECRET');
 const r=evidence?.run;
 need(String(r?.id)===context.GITHUB_RUN_ID&&r.display_title==='Season 1 native PREOPEN epoch issuance '+v.intentSha256&&evidence.osMain===i.osCommit&&evidence.worldMain===i.worldCommit&&binding?.issuerRunId===context.GITHUB_RUN_ID&&binding.issuerOsCommit===i.osCommit&&binding.issuerWorldCommit===i.worldCommit&&![binding.issuerRunId,binding.B?.runId,binding.C?.runId].includes(i.priorLoginRunId),'CURRENT_BINDING');
 verifySeason1NativeRun({osCommit:i.osCommit,dispatcherId:134145263,workflowPath:workflow},{run:r,mainCommit:evidence.osMain});
 const protection=validateProtection(evidence.environment,evidence.branchPolicies,{environmentId:29683682828});
 return reviewPriorChain({envelope,claimed,context,binding,cEnvelope,cClaimed,evidence},protection,now);
}
// Historical dependencies only. No assertion about the current route, approval or DB.
export function reviewPriorChain({envelope,claimed,context,binding,cEnvelope,cClaimed,evidence},protection,now){
 const v=validateEpochEnvelope(envelope,claimed,now),i=envelope.intent;
 const m=cEnvelope?.manifest;
 need(cEnvelope&&Object.getPrototypeOf(cEnvelope)===Object.prototype&&Object.keys(cEnvelope).sort().join(',')==='manifest,planSha256'&&/^[a-f0-9]{64}$/.test(cEnvelope.planSha256??''),'C_ENVELOPE');
 validateFreshFoundationManifest(m,sha(canonical(m)),Date.parse(evidence.priorEvidence?.C?.run?.created_at));
 need(cClaimed===binding.C.manifestSha256&&sha(canonical(cEnvelope))===cClaimed&&m?.purpose==='INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION'&&m.osCommit===binding.C.osCommit&&m.worldCommit===binding.C.worldCommit&&m.priorEpochRunId===binding.B.runId&&m.priorEpochManifestSha256===binding.B.manifestSha256&&m.worldReviewHead==='30f633014e1babf5ee42fa89c28713f29ab365ad','C_APPROVED_MANIFEST_BINDING');
 const login=evidence.priorLogin;
 need(String(login?.id)===i.priorLoginRunId&&login.status==='completed'&&login.conclusion==='success'&&login.run_attempt===1&&login.repository?.id===1308370230&&login.head_repository?.id===1308370230&&login.path===workflow&&login.head_branch==='main'&&login.event==='workflow_dispatch'&&login.actor?.id===134145263&&login.triggering_actor?.id===134145263&&/^[a-f0-9]{40}$/.test(login.head_sha??''),'PRIOR_LOGIN_RUN');
 verifySeason1NativeApproval({authorizedManifestSha256:i.priorLoginManifestSha256},{run:login,approvals:evidence.priorLoginApprovals},i.priorLoginManifestSha256,'Season 1 native PREOPEN machine login enrollment '+i.priorLoginManifestSha256);
 const jobs=evidence.priorLoginJobs;
 need(Array.isArray(jobs?.jobs)&&jobs.total_count===jobs.jobs.length,'PRIOR_LOGIN_COMPLETE_JOBS');
 const matched=jobs.jobs.filter(j=>j.name==='season1-native-preopen-login-protected');
 need(matched.length===1,'PRIOR_LOGIN_PROTECTED_JOB');
 const job=matched[0],steps=['Seal non-secret PREOPEN machine login metadata without production credentials','Enroll five approved fixed machine identities once and read back'];
 need(String(job.run_id)===i.priorLoginRunId&&job.run_attempt===1&&job.head_sha===login.head_sha&&job.status==='completed'&&job.conclusion==='success'&&Array.isArray(job.steps)&&steps.every(name=>{const a=job.steps.filter(x=>x.name===name);return a.length===1&&a[0].status==='completed'&&a[0].conclusion==='success'}),'PRIOR_LOGIN_STEPS');
 normalizeExactCompare(login.head_sha,i.osCommit,evidence.priorLoginCompare,evidence.priorLoginCompareComplete);
 const history=reviewFirstEpochPriorInstallEvidence(binding,evidence.priorEvidence,now);
 return Object.freeze({classification:'FIRST_EPOCH_NATIVE_PREFLIGHT_REVIEW_ONLY',runId:context.GITHUB_RUN_ID,intentSha256:v.intentSha256,protection,history,requiresFreshProtectedCatalog:true,canIssue:false,canRegister:false,canStart:false});
}
