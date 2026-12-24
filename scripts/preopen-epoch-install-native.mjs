/** Exact B epoch owner schema install only. No credential generation, ticket, lease or START.
 * Native protected environment provides authorization. Each accepted run performs at most
 * one write and one exact read-only reconciliation, even after a transport error. */
import {createHash} from 'node:crypto';
import {readFile,writeFile,appendFile,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {FIXED,canonical} from './season1-dual-admin-atomic-import.mjs';
import {RECOVERY} from './season1-dual-admin-recovery.mjs';
import {githubReadOnly,validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {renderNativeEpochInstallCandidate} from './preopen-epoch-install-review.mjs';
import {verifyEpochInstalledCatalogReview} from './preopen-epoch-install-catalog-review.mjs';
const H=/^[a-f0-9]{64}$/,G=/^[a-f0-9]{40}$/,ID=/^[1-9][0-9]{0,15}$/;
const hash=s=>createHash('sha256').update(s).digest('hex'),need=(v,c)=>{if(!v)throw Error('NATIVE_EPOCH_INSTALL_'+c)};
const exact=(x,ks)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===ks.slice().sort().join(',');
const wf='.github/workflows/release-world-v2-schema.yml',repo=FIXED.repo,base='/repos/'+repo,world='/repos/samuelq800/econmind-os-world-simulation';
export const purpose='INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_EPOCH_V2';
const title=d=>'Season 1 native PREOPEN epoch installation '+d;
const source='docs/reviews/preopen-recovery-20261224/preopen-epoch-owner-review-candidate.sql';
const sealedPlans=new WeakSet(),consumedPlans=new WeakSet();
const fixedSha='fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a';
export function validateInstallEnvelope(m,claimed,now=Date.now()){
 const i=m?.install;
 need(exact(m,['install','worldReviewHead','priorLoginRunId','priorLoginManifestSha256','planSha256'])&&
 exact(i,['purpose','osCommit','worldCommit','candidateSha256','admissionRef','capacitySha256','expiresAt','protection'])&&i.purpose===purpose&&i.candidateSha256===fixedSha&&
 [i.osCommit,i.worldCommit,m.worldReviewHead].every(v=>G.test(v))&&
 [i.capacitySha256,i.protection,m.priorLoginManifestSha256,m.planSha256].every(v=>H.test(v))&&ID.test(m.priorLoginRunId)&&
 /^ADMISSION_[A-F0-9]{64}$/.test(i.admissionRef)&&Number.isFinite(Date.parse(i.expiresAt))&&new Date(Date.parse(i.expiresAt)).toISOString()===i.expiresAt&&Date.parse(i.expiresAt)>now&&Date.parse(i.expiresAt)<=now+3600000&&hash(canonical(m))===claimed,'MANIFEST');
 return m;
}
export function verifyInstallRun(m,claimed,ctx,e,protectedJob,now=Date.now()){
 validateInstallEnvelope(m,claimed,now);const i=m.install;
 need(ctx.repository===repo&&ctx.ref==='refs/heads/main'&&ctx.event==='workflow_dispatch'&&ctx.attempt==='1'&&ctx.actor===String(FIXED.dispatcherId)&&ctx.sha===i.osCommit&&ctx.workflowRef===repo+'/'+wf+'@refs/heads/main'&&ctx.job===(protectedJob?'season1-native-epoch-install-protected':'season1-native-epoch-install-preflight')&&ID.test(ctx.runId)&&ctx.runId!==m.priorLoginRunId&&String(e.run.id)===ctx.runId&&e.run.display_title===title(claimed),'CONTEXT');
 need(e.osMain===i.osCommit&&e.worldMain===i.worldCommit&&e.pr?.number===331&&e.pr.merged===true&&e.pr.base?.ref==='main'&&e.pr.head?.sha===m.worldReviewHead&&G.test(e.pr.merge_commit_sha)&&e.lineage?.behind_by===0&&['identical','ahead'].includes(e.lineage.status),'WORLD_LINEAGE');
 const approval=e.reviews.filter(r=>r.user?.id===FIXED.reviewerId&&r.commit_id===m.worldReviewHead).at(-1);
 need(approval?.state==='APPROVED','WORLD_EXACT_REVIEW');
 const protection=validateProtection(e.environment,e.policies,{environmentId:FIXED.envId});
 need(protection===i.protection&&(!protectedJob||ctx.preflightProtection===protection),'PROTECTION');
 verifySeason1NativeRun({osCommit:i.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:wf},{run:e.run,mainCommit:e.osMain});
 const p=e.priorLogin;
 need(String(p?.id)===m.priorLoginRunId&&p.status==='completed'&&p.conclusion==='success'&&p.run_attempt===1&&p.path===wf&&p.head_branch==='main'&&p.event==='workflow_dispatch'&&p.repository?.id===e.run.repository?.id&&p.head_repository?.id===e.run.repository?.id&&p.actor?.id===FIXED.dispatcherId&&p.triggering_actor?.id===FIXED.dispatcherId,'LOGIN_RUN');
 verifySeason1NativeApproval({authorizedManifestSha256:m.priorLoginManifestSha256},{run:p,approvals:e.priorApprovals},m.priorLoginManifestSha256,'Season 1 native PREOPEN machine login enrollment '+m.priorLoginManifestSha256);
 if(protectedJob)verifySeason1NativeApproval({authorizedManifestSha256:claimed},{run:e.run,approvals:e.approvals},claimed,title(claimed));
 return protection;
}
export function renderExactInstallPlan(m,claimed,candidate,now=Date.now()){
 validateInstallEnvelope(m,claimed,now);const p=renderNativeEpochInstallCandidate(m.install,candidate,hash(canonical(m.install)),now);
 need(p.classification==='NATIVE_INSTALL_TRANSACTION_CANDIDATE_NO_AUTHORITY'&&p.canInstall===false&&p.canIssue===false&&p.canStart===false&&hash(p.sql)===p.sqlSha256&&p.catalog.readback.read_only===true&&p.catalog.readback.neverReplay===true,'PLAN');
 const digest=installPlanDigest(p);
 need(digest===m.planSha256,'PLAN_DIGEST');
 sealedPlans.add(p);return p;
}
const preflightQuery="select current_setting('transaction_read_only')='on' as read_only, exists(select from pg_control_system() where not pg_is_in_recovery() and inet_server_addr() is not null and encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='"+RECOVERY.target+"') as target, to_regclass('world_v2.preopen_epoch_ticket') is null and to_regrole('world_v2_preopen_epoch_owner') is null as absent, not exists(select from world_v2.preopen_ticket) and not exists(select from world_v2.world_writer_lease) as empty, exists(select from world_v2.world_head where world_id='"+FIXED.worldId+"' and world_version=0 and event_sequence=0) as h0";
function readbackRequest(plan){
 need(!plan.catalog.readback.sql.includes(';'),'CATALOG_SINGLE_STATEMENT');
 return "select q.*, current_setting('transaction_read_only')='on' as read_only, exists(select from pg_control_system() where not pg_is_in_recovery() and inet_server_addr() is not null and encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='"+RECOVERY.target+"') as target from ("+plan.catalog.readback.sql+") q";
}
export const installPlanDigest=p=>hash(canonical({sqlSha256:p.sqlSha256,readbackSha256:hash(readbackRequest(p))}));
export async function runInstallOnce(plan,call){
 need(sealedPlans.has(plan)&&!consumedPlans.has(plan)&&plan?.classification==='NATIVE_INSTALL_TRANSACTION_CANDIDATE_NO_AUTHORITY'&&plan.candidateSha256===fixedSha&&plan.canInstall===false&&hash(plan.sql)===plan.sqlSha256&&plan.catalog.readback.read_only===true&&hash(plan.catalog.readback.sql)===plan.catalog.readback.sha256,'EXACT_PLAN');
 consumedPlans.add(plan);
 const pre=await call(preflightQuery,true);need(Array.isArray(pre)&&pre.length===1&&exact(pre[0],['read_only','target','absent','empty','h0'])&&Object.values(pre[0]).every(x=>x===true),'READ_ONLY_PRECONDITION');
 let writeOutcome='HTTP_OK';try{await call(plan.sql,false)}catch{writeOutcome='TRANSPORT_UNKNOWN_OR_REJECTED'}
 let readback;try{readback=await call(readbackRequest(plan),true)}catch{readback=null}
  const valid=Array.isArray(readback)&&readback.length===1&&readback[0]?.read_only===true&&readback[0]?.target===true;
 const rows=valid?[Object.fromEntries(Object.entries(readback[0]).filter(([k])=>k!=='read_only'&&k!=='target'))]:null;
 const result=verifyEpochInstalledCatalogReview(plan.catalog,rows);
 return Object.freeze({writeOutcome,exactInstalledH0:result.exactInstalledH0,neverReplay:true,canIssue:false,canStart:false});
}
async function worldGet(route){
 need(route.startsWith(world+'/')&&/^\/(branches\/main|pulls\/331(?:\/reviews\?per_page=100)?|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/.test(route.slice(world.length)),'WORLD_ROUTE');
 for(let n=0;n<4;n++){
  const r=await fetch('https://api.github.com'+route,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+process.env.GITHUB_TOKEN}});
  if(r.ok){need(!r.headers.get('link')?.includes('rel="next"'),'WORLD_PAGINATION');return r.json()}
  if(r.status!==403||n===3||r.headers.get('x-ratelimit-remaining')==='0')throw Error('NATIVE_EPOCH_WORLD_EVIDENCE_'+r.status);
  const hint=r.headers.get('retry-after');need(!hint,'RATE_LIMIT_HINT');
  await new Promise(r=>setTimeout(r,[250,500,1000][n]));
 }
}
async function native(m,claimed,protectedJob){
 const env=process.env,get=githubReadOnly(env.GITHUB_TOKEN),run=base+'/actions/runs/'+env.GITHUB_RUN_ID,prior=base+'/actions/runs/'+m.priorLoginRunId;
 const [r,os,wm,pr,reviews,environment,policies,priorLogin,priorApprovals]=await Promise.all([get(run),get(base+'/branches/main'),worldGet(world+'/branches/main'),worldGet(world+'/pulls/331'),worldGet(world+'/pulls/331/reviews?per_page=100'),get(base+'/environments/supabase-production'),get(base+'/environments/supabase-production/deployment-branch-policies?per_page=100'),get(prior),get(prior+'/approvals')]);
 need(G.test(pr.merge_commit_sha??''),'WORLD_MERGE');
 const lineage=await worldGet(world+'/compare/'+pr.merge_commit_sha+'...'+m.install.worldCommit);
 const ctx={repository:env.GITHUB_REPOSITORY,ref:env.GITHUB_REF,event:env.GITHUB_EVENT_NAME,attempt:env.GITHUB_RUN_ATTEMPT,actor:env.GITHUB_ACTOR_ID,sha:env.GITHUB_SHA,workflowRef:env.GITHUB_WORKFLOW_REF,job:env.GITHUB_JOB,runId:env.GITHUB_RUN_ID,preflightProtection:env.SEASON1_EPOCH_INSTALL_PREFLIGHT_PROTECTION};
 return verifyInstallRun(m,claimed,ctx,{run:r,osMain:os.commit.sha,worldMain:wm.commit.sha,pr,reviews,lineage,environment,policies,priorLogin,priorApprovals,approvals:protectedJob?await get(run+'/approvals'):[]},protectedJob);
}
async function management(query,readOnly){
 const token=process.env.SUPABASE_ACCESS_TOKEN;need(token,'PROTECTED_CREDENTIAL');
 const r=await fetch('https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query',{method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({query,read_only:readOnly})});
 if(!r.ok)throw Error('NATIVE_EPOCH_MANAGEMENT_'+r.status);
 return r.json();
}
async function main(mode){
 const env=process.env,raw=env.SEASON1_NATIVE_EPOCH_INSTALL_MANIFEST,m=JSON.parse(raw??'null'),claimed=env.SEASON1_MANIFEST_SHA256;
 need(raw===canonical(m),'CANONICAL');validateInstallEnvelope(m,claimed);
 if(mode==='preflight'){need(!env.SUPABASE_ACCESS_TOKEN,'PREFLIGHT_NO_SECRET');const p=await native(m,claimed,false);await appendFile(env.GITHUB_OUTPUT,'environment=supabase-production\nprotection='+p+'\n');return}
 need(['render','execute'].includes(mode),'MODE');await native(m,claimed,true);
 const root=await realpath(path.join(env.RUNNER_TEMP,'world-native-epoch-install'));need(root===path.resolve(env.RUNNER_TEMP,'world-native-epoch-install')&&execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===m.install.worldCommit&&!execFileSync('git',['-C',root,'status','--porcelain=v1','--untracked-files=all'],{encoding:'utf8'}).trim(),'CHECKOUT');
 const candidate=execFileSync('git',['-C',root,'show',m.install.worldCommit+':'+source],{encoding:'utf8',maxBuffer:1024*1024});
 const plan=renderExactInstallPlan(m,claimed,candidate),seal=canonical({manifestSha256:claimed,sqlSha256:plan.sqlSha256,readbackSha256:hash(readbackRequest(plan))});
 const file=path.join(env.RUNNER_TEMP,'epoch-install-seal.json');
 if(mode==='render'){need(!env.SUPABASE_ACCESS_TOKEN,'RENDER_NO_SECRET');await writeFile(file,seal,{mode:0o600,flag:'wx'});console.log('NATIVE_EPOCH_INSTALL_SEALED');return}
 need(await readFile(file,'utf8')===seal,'SEAL');const result=await runInstallOnce(plan,management);
 console.log(JSON.stringify(result));need(result.exactInstalledH0,'HOLD_UNKNOWN_NEVER_REPLAY');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1});