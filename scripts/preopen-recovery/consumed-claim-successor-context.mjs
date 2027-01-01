// Actual successor-only context checks; original recovery is unchanged.
import {parse,history,need,base,sha} from './evidence.mjs';
import {validateSuccessorOuter,reviewNativeSuccessorAuthority} from './consumed-claim-native-authority-review.mjs';
import {jsonGet} from '../preopen-first-epoch-protected-readonly-http.mjs';
import {validateProtection} from '../check-world-v2-season1-install-protection.mjs';
import {canonical} from '../season1-dual-admin-atomic-import.mjs';
import {isMeasuredFirstEpochNativeCheckout} from '../preopen-first-epoch-native-checkout-review.mjs';
const repo='samuelq800/econmind-os', path='.github/workflows/recover-consumed-preopen-claim-successor.yml';
export function successorParse(raw,approved,runId,now=Date.now()){
 const s=validateSuccessorOuter(raw,approved,now);
 const a=parse(canonical(s.outer.recovery),s.outer.recoverySha256,runId,now);
 need(runId!==s.outer.failedRun,'SUCCESSOR_RUN');
 return Object.freeze({...a,manifest:approved,outer:s.outer,outerRaw:raw,slotSha256:s.slotSha256});
}
export function successorContext(a,protectedJob,e=process.env){
 const job=protectedJob?'season1-native-epoch-protected':'epoch1-recovery-preflight';
 need(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY===repo&&e.GITHUB_REPOSITORY_ID==='1308370230'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_JOB===job&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.GITHUB_ACTOR_ID==='134145263'&&e.GITHUB_SHA===a.i.osCommit&&e.GITHUB_WORKFLOW_SHA===a.i.osCommit&&e.GITHUB_WORKFLOW_REF===repo+'/'+path+'@refs/heads/main'&&e.GITHUB_RUN_ID===a.runId&&e.GITHUB_TOKEN,'SUCCESSOR_CONTEXT');
 const secret=[e.SUPABASE_ACCESS_TOKEN,e.RECOVERY_RELEASE_PASSWORD,e.RECOVERY_FACT_PASSWORD,e.RECOVERY_STATE_PASSWORD];
 need(protectedJob?secret.every(Boolean)&&new Set(secret).size===4&&e.PREARM_PROTECTION===a.protection:!secret.some(Boolean),'SUCCESSOR_SECRET_BOUNDARY');
}
export async function successorCurrent(a,proof,prior){
 const e=process.env,protectedJob=!!proof;successorContext(a,protectedJob,e);
 const get=async p=>(await jsonGet(p,e.GITHUB_TOKEN,fetch)).body;
 const route=base+'/actions/runs/'+a.runId, env=base+'/environments/supabase-production';
 const [run,main,world,environment,branchPolicies,approvals]=await Promise.all([get(route),get(base+'/branches/main'),get(base+'-world-simulation/branches/main'),get(env),get(env+'/deployment-branch-policies?per_page=100'),protectedJob?get(route+'/approvals'):null]);
 const osMain=main.commit?.sha,worldMain=world.commit?.sha;
 need(String(run.id)===a.runId&&run.status==='in_progress'&&run.run_attempt===1&&run.repository?.id===1308370230&&run.head_repository?.id===1308370230&&run.head_sha===a.i.osCommit&&osMain===a.i.osCommit&&worldMain===a.i.worldCommit&&run.head_branch==='main'&&run.event==='workflow_dispatch'&&run.path===path&&run.actor?.id===134145263&&run.triggering_actor?.id===134145263&&run.display_title==='Season 1 consumed PREOPEN claim successor '+a.manifest&&validateProtection(environment,branchPolicies,{environmentId:29683682828})===a.protection,'SUCCESSOR_CURRENT');
 if(!protectedJob)return;
 need(isMeasuredFirstEpochNativeCheckout(proof),'SUCCESSOR_MEASURED_CHECKOUT');
 const ctx={repository:repo,ref:e.GITHUB_REF,event:e.GITHUB_EVENT_NAME,attempt:e.GITHUB_RUN_ATTEMPT,sha:e.GITHUB_SHA,actorId:e.GITHUB_ACTOR_ID,workflowRef:e.GITHUB_WORKFLOW_REF,job:e.GITHUB_JOB,runId:a.runId,...proof,preflightProtection:e.PREARM_PROTECTION};
 const g=reviewNativeSuccessorAuthority(a.outerRaw,a.manifest,ctx,{...prior,run,approvals,environment,branchPolicies,osMain,worldMain});
 return Object.freeze({...g,classification:'NATIVE_RUN_EVIDENCE_REVIEW_ONLY'});
}
