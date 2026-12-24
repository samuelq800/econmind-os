/** Native C foundation install, only after independently approved B installation.
 * No host/due/scheduler activation, permit, lease or START. One write at most.
 */
import {createHash} from 'node:crypto';
import {readFile,writeFile,appendFile,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {FIXED,canonical} from './season1-dual-admin-atomic-import.mjs';
import {githubReadOnly,validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {validateFreshFoundationManifest,sealFreshFoundationPlan,runSealedFreshFoundationOnce,foundationPlanDigest} from './continuous-foundation-install-plan.mjs';
const H=/^[a-f0-9]{64}$/,G=/^[a-f0-9]{40}$/,ID=/^[1-9][0-9]{0,15}$/;
const hash=s=>createHash('sha256').update(s).digest('hex');
const need=(v,c)=>{if(!v)throw Error('NATIVE_C_FOUNDATION_'+c)};
const exact=(x,ks)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===ks.slice().sort().join(',');
const wf='.github/workflows/release-world-v2-schema.yml',repo=FIXED.repo,base='/repos/'+repo,world='/repos/samuelq800/econmind-os-world-simulation';
export const purpose='INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION';
const title=d=>'Season 1 native continuous foundation installation '+d;
const priorTitle=d=>'Season 1 native PREOPEN epoch installation '+d;
const reviewedBInstallMain='3a3d393401f0ab90c5de4cfc5d3c9ed7843f72d0';
function exactOsAncestor(v,from,to){
 const same=from===to;return v?.base_commit?.sha===from&&v?.merge_base_commit?.sha===from&&v.behind_by===0&&v.status===(same?'identical':'ahead')&&Array.isArray(v.commits)&&Number.isSafeInteger(v.ahead_by)&&v.total_commits===v.ahead_by&&v.commits.length===v.ahead_by&&(same?v.ahead_by===0:v.ahead_by>0&&v.commits.at(-1)?.sha===to);
}
const preJob='season1-native-continuous-foundation-preflight',protectedJobName='season1-native-continuous-foundation-protected';
export function validateNativeFoundationEnvelope(e,claimed,now=Date.now()){
 need(exact(e,['manifest','planSha256'])&&H.test(e.planSha256)&&H.test(claimed)&&hash(canonical(e))===claimed,'ENVELOPE');
 validateFreshFoundationManifest(e.manifest,hash(canonical(e.manifest)),now);return e;
}
export function verifyFoundationNativeRun(e,claimed,ctx,v,protectedJob,now=Date.now()){
 validateNativeFoundationEnvelope(e,claimed,now);const m=e.manifest;
 need(ctx.repository===repo&&ctx.ref==='refs/heads/main'&&ctx.event==='workflow_dispatch'&&ctx.attempt==='1'&&ctx.actor===String(FIXED.dispatcherId)&&ctx.sha===m.osCommit&&ctx.workflowRef===repo+'/'+wf+'@refs/heads/main'&&ctx.job===(protectedJob?protectedJobName:preJob)&&ID.test(ctx.runId)&&ctx.runId!==m.priorEpochRunId&&String(v.run.id)===ctx.runId&&v.run.display_title===title(claimed),'CONTEXT');
 need(v.osMain===m.osCommit&&v.worldMain===m.worldCommit&&v.pr?.number===331&&v.pr.merged===true&&v.pr.base?.ref==='main'&&v.pr.head?.sha===m.worldReviewHead&&G.test(v.pr.merge_commit_sha)&&v.lineage?.behind_by===0&&['identical','ahead'].includes(v.lineage.status),'WORLD_LINEAGE');
 const approval=v.reviews.filter(r=>r.user?.id===FIXED.reviewerId&&r.commit_id===m.worldReviewHead).at(-1);
 need(approval?.state==='APPROVED','WORLD_EXACT_REVIEW');
 const protection=validateProtection(v.environment,v.policies,{environmentId:FIXED.envId});
 need(protection===m.protection&&(!protectedJob||ctx.preflightProtection===protection),'PROTECTION');
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:wf},{run:v.run,mainCommit:v.osMain});
 const p=v.priorEpoch;
 need(String(p?.id)===m.priorEpochRunId&&p.status==='completed'&&p.conclusion==='success'&&p.run_attempt===1&&p.path===wf&&p.head_branch==='main'&&p.event==='workflow_dispatch'&&G.test(p.head_sha??'')&&p.repository?.id===v.run.repository?.id&&p.head_repository?.id===v.run.repository?.id&&p.actor?.id===FIXED.dispatcherId&&p.triggering_actor?.id===FIXED.dispatcherId,'PRIOR_B_RUN');
 need(exactOsAncestor(v.priorBReviewedLineage,reviewedBInstallMain,p.head_sha)&&exactOsAncestor(v.priorBCurrentLineage,p.head_sha,m.osCommit),'PRIOR_B_OS_LINEAGE');
 verifySeason1NativeApproval({authorizedManifestSha256:m.priorEpochManifestSha256},{run:p,approvals:v.priorApprovals},m.priorEpochManifestSha256,priorTitle(m.priorEpochManifestSha256));
 const jobs=v.priorJobs?.jobs;
 need(Array.isArray(jobs)&&v.priorJobs.total_count===jobs.length,'PRIOR_B_JOB_LIST');
 const b=jobs.filter(j=>j.name==='season1-native-epoch-install-protected');
 need(b.length===1&&b[0].status==='completed'&&b[0].conclusion==='success'&&String(b[0].run_id)===m.priorEpochRunId&&Array.isArray(b[0].steps),'PRIOR_B_PROTECTED_JOB');
 for(const n of ['Seal B schema only after native protected approval','Install exact empty B schema once; read only reconcile; never activate']){
  const step=b[0].steps.filter(s=>s.name===n);need(step.length===1&&step[0].conclusion==='success','PRIOR_B_STEP');
 }
 if(protectedJob)verifySeason1NativeApproval({authorizedManifestSha256:claimed},{run:v.run,approvals:v.approvals},claimed,title(claimed));
 return protection;
}
async function worldGet(route,token){
 need(route.startsWith(world+'/')&&/^\/(branches\/main|pulls\/331(?:\/reviews\?per_page=100)?|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/.test(route.slice(world.length)),'WORLD_ROUTE');
 for(let n=0;n<4;n++){
  const r=await fetch('https://api.github.com'+route,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+token}});
  if(r.ok){need(!r.headers.get('link')?.includes('rel="next"'),'WORLD_PAGINATION');return r.json()}
  if(r.status!==403||n===3||r.headers.get('x-ratelimit-remaining')==='0')throw Error('NATIVE_C_WORLD_EVIDENCE_'+r.status);
  need(!r.headers.get('retry-after'),'RATE_LIMIT_HINT');
  await new Promise(r=>setTimeout(r,[250,500,1000][n]));
 }
}
async function osCompare(from,to,token){
 need(G.test(from)&&G.test(to)&&token,'OS_COMPARE_ROUTE');
 const r=await fetch('https://api.github.com'+base+'/compare/'+from+'...'+to,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+token}});
 need(r.status===200&&!r.headers.get('link')?.includes('rel="next"'),'OS_COMPARE_EVIDENCE');
 return r.json();
}
async function native(e,claimed,protectedJob){
 const env=process.env,m=e.manifest,get=githubReadOnly(env.GITHUB_TOKEN),wg=route=>worldGet(route,env.GITHUB_TOKEN);
 const run=base+'/actions/runs/'+env.GITHUB_RUN_ID,prior=base+'/actions/runs/'+m.priorEpochRunId;
 const [r,os,wm,pr,reviews,environment,policies,priorEpoch,priorApprovals,priorJobs]=await Promise.all([get(run),get(base+'/branches/main'),wg(world+'/branches/main'),wg(world+'/pulls/331'),wg(world+'/pulls/331/reviews?per_page=100'),get(base+'/environments/supabase-production'),get(base+'/environments/supabase-production/deployment-branch-policies?per_page=100'),get(prior),get(prior+'/approvals'),get(prior+'/jobs?per_page=100')]);
 need(G.test(pr.merge_commit_sha??''),'WORLD_MERGE');
 need(G.test(priorEpoch.head_sha??''),'PRIOR_B_OS_COMMIT');
 const [lineage,priorBReviewedLineage,priorBCurrentLineage]=await Promise.all([wg(world+'/compare/'+pr.merge_commit_sha+'...'+m.worldCommit),osCompare(reviewedBInstallMain,priorEpoch.head_sha,env.GITHUB_TOKEN),osCompare(priorEpoch.head_sha,m.osCommit,env.GITHUB_TOKEN)]);
 const ctx={repository:env.GITHUB_REPOSITORY,ref:env.GITHUB_REF,event:env.GITHUB_EVENT_NAME,attempt:env.GITHUB_RUN_ATTEMPT,actor:env.GITHUB_ACTOR_ID,sha:env.GITHUB_SHA,workflowRef:env.GITHUB_WORKFLOW_REF,job:env.GITHUB_JOB,runId:env.GITHUB_RUN_ID,preflightProtection:env.SEASON1_C_FOUNDATION_PREFLIGHT_PROTECTION};
 return verifyFoundationNativeRun(e,claimed,ctx,{run:r,osMain:os.commit.sha,worldMain:wm.commit.sha,pr,reviews,lineage,environment,policies,priorEpoch,priorApprovals,priorJobs,priorBReviewedLineage,priorBCurrentLineage,approvals:protectedJob?await get(run+'/approvals'):[]},protectedJob);
}
async function exactSources(root,head){
 need(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===head&&!execFileSync('git',['-C',root,'status','--porcelain=v1','--untracked-files=all'],{encoding:'utf8'}).trim(),'CHECKOUT');
 const dir=path.join(root,'docs/reviews/preopen-recovery-20261224');
 const {readFoundationSources,renderContinuousEpochFoundationReview}=await import(pathToFileURL(path.join(dir,'continuous-epoch-foundation-renderer.mjs')));
 const {reviewFreshContinuousFoundationCatalog}=await import(pathToFileURL(path.join(dir,'continuous-fresh-core-catalog-review.mjs')));
 const parts=readFoundationSources(root),{clock:clockHead,...rest}=parts.parts;
 const catalog=reviewFreshContinuousFoundationCatalog({...parts.base,clockHead,...rest});
 return {foundationReviewSql:renderContinuousEpochFoundationReview(parts).sql,preflight:catalog.preflight,postflight:catalog.postflight,bOwnerSql:await readFile(path.join(dir,'preopen-epoch-owner-review-candidate.sql'),'utf8'),bLegacySql:await readFile(path.join(root,'database/proposals/preopen-owner/registered-preopen.sql'),'utf8')};
}
async function management(query,readOnly){
 const token=process.env.SUPABASE_ACCESS_TOKEN;need(token,'PROTECTED_CREDENTIAL');
 const r=await fetch('https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query',{method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({query,read_only:readOnly})});
 if(!r.ok)throw Error('NATIVE_C_MANAGEMENT_'+r.status);
 return r.json();
}
async function main(mode){
 const env=process.env,raw=env.SEASON1_NATIVE_C_FOUNDATION_MANIFEST,e=JSON.parse(raw??'null'),claimed=env.SEASON1_MANIFEST_SHA256;
 need(raw===canonical(e),'CANONICAL');validateNativeFoundationEnvelope(e,claimed);
 if(mode==='preflight'){need(!env.SUPABASE_ACCESS_TOKEN,'PREFLIGHT_NO_SECRET');const p=await native(e,claimed,false);await appendFile(env.GITHUB_OUTPUT,'environment=supabase-production\nprotection='+p+'\n');return}
 need(['render','execute'].includes(mode),'MODE');await native(e,claimed,true);
 const root=await realpath(path.join(env.RUNNER_TEMP,'world-native-continuous-foundation'));need(root===path.resolve(env.RUNNER_TEMP,'world-native-continuous-foundation'),'CHECKOUT_ROOT');
 const sources=await exactSources(root,e.manifest.worldReviewHead);
 const plan=sealFreshFoundationPlan(e,claimed,sources),seal=canonical({manifestSha256:claimed,planSha256:foundationPlanDigest(plan)});
 const file=path.join(env.RUNNER_TEMP,'continuous-foundation-install-seal.json');
 if(mode==='render'){need(!env.SUPABASE_ACCESS_TOKEN,'RENDER_NO_SECRET');await writeFile(file,seal,{mode:0o600,flag:'wx'});console.log('NATIVE_C_FOUNDATION_INSTALL_SEALED');return}
 need(await readFile(file,'utf8')===seal,'SEAL');const result=await runSealedFreshFoundationOnce(plan,management);
 console.log(JSON.stringify(result));need(result.exactInstalledH0,'HOLD_UNKNOWN_NEVER_REPLAY');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1});
