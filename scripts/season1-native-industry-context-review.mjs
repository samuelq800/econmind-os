/** Source-only native context review. No workflow dispatch, no production
 * credential, no execution path. The exact Industry SQL still has a sentinel.
 * Independently reviewed native wiring must preserve all these gates.
 */
import { createHash } from 'node:crypto';
import { FIXED, canonical } from './season1-dual-admin-atomic-import.mjs';
import { githubReadOnly, validateProtection } from './check-world-v2-season1-install-protection.mjs';
import { verifySeason1NativeRun, verifySeason1NativeApproval } from './world-v2-season1-490-install-review.mjs';
import { priorExactCNative } from './season1-native-c-source-release.mjs';
import { worldEvidenceRoute, verifyIntegratedWorldC } from './season1-native-integrated-world-review.mjs';
import { industryReviewHeads, validateIndustryManifest, renderIndustryProtectedReview } from './season1-native-industry-plan-review.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=(ok,c)=>{if(!ok)throw Error('NATIVE_INDUSTRY_CONTEXT_REVIEW_'+c);};
const wp='/repos/samuelq800/econmind-os-world-simulation',op='/repos/'+FIXED.repo,workflow='.github/workflows/release-world-v2-schema.yml';
const title=digest=>'Season 1 native Industry schema installation '+digest;
const reviews=[270,284,288];const commit=/^[a-f0-9]{40}$/u;
export function readIndustryManifest(raw,digest,now=Date.now()){
 const m=validateIndustryManifest(JSON.parse(raw),now);
 need(raw===canonical(m)&&sha(raw)===digest,'MANIFEST_DIGEST');return m;
}
export function industryWorldEvidenceRoute(route){
 const extra=reviews.flatMap(n=>[wp+'/pulls/'+n+'/reviews?per_page=100',wp+'/actions/runs?head_sha='+industryReviewHeads[n]+'&event=pull_request&per_page=100']);
 return extra.includes(route)||worldEvidenceRoute(route);
}
export async function industryWorldGet(route,token,request=fetch,pause=ms=>new Promise(r=>setTimeout(r,ms))){
 need(industryWorldEvidenceRoute(route)&&typeof token==='string'&&token.length>0&&!/\s/u.test(token),'FIXED_READ_ROUTE_TOKEN');
 for(let i=0;i<4;i++){
  const r=await request('https://api.github.com'+route,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+token}});
  if(r.ok){need(!r.headers?.get('link')?.includes('rel="next"'),'PAGINATION_UNVERIFIED');return r.json();}
  if(r.status!==403||i===3||r.headers?.get('x-ratelimit-remaining')==='0')throw Error('NATIVE_INDUSTRY_CONTEXT_REVIEW_WORLD_EVIDENCE_'+r.status);
  const hint=r.headers?.get('retry-after'),ms=hint?(/^\d+$/u.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now()):0;need(Number.isFinite(ms)&&ms<=2000,'WORLD_RETRY_BUDGET');await pause(Math.max([250,500,1000][i],ms,0));
 }
}
export async function verifyIndustryMergeLineage(m,get,now=Date.now()){
 validateIndustryManifest(m,now);
 const main=await get(wp+'/branches/main');need(main?.name==='main'&&main.commit?.sha===m.worldCommit,'WORLD_CURRENT_MAIN');
 for(const n of reviews){
  const head=industryReviewHeads[n],pr=await get(wp+'/pulls/'+n);
  need(pr?.merged===true&&pr.base?.ref==='main'&&pr.head?.sha===head&&pr.user?.id===FIXED.reviewerId&&commit.test(pr.merge_commit_sha??''),'WORLD_EXACT_MAIN_MERGE_'+n);
  const [cmp,rs,ci]=await Promise.all([get(wp+'/compare/'+pr.merge_commit_sha+'...'+m.worldCommit),get(wp+'/pulls/'+n+'/reviews?per_page=100'),get(wp+'/actions/runs?head_sha='+head+'&event=pull_request&per_page=100')]);
  need(cmp?.behind_by===0&&['ahead','identical'].includes(cmp.status),'WORLD_ANCESTRY_'+n);
  // Samuel is source author; Lagesan must independently review this exact head.
  const decisions=Array.isArray(rs)?rs.filter(r=>r.user?.id===FIXED.dispatcherId&&['APPROVED','CHANGES_REQUESTED','DISMISSED'].includes(r.state)).sort((a,b)=>Number(b.id)-Number(a.id)):[];
  need(decisions[0]?.state==='APPROVED'&&decisions[0]?.commit_id===head,'WORLD_INDEPENDENT_REVIEW_'+n);
  const names=n===270?['Industry CHUNKED source-only review','V09 PostgreSQL candidate','Office connection contracts and client regressions','Season 1 fixed H0 review']:['Industry CHUNKED source-only review','V09 PostgreSQL candidate'];
  need(Array.isArray(ci?.workflow_runs),'WORLD_CHECKS_'+n);
  for(const name of names){
   const latest=ci.workflow_runs.filter(r=>r.name===name&&r.head_sha===head&&r.event==='pull_request').sort((a,b)=>Number(b.id)-Number(a.id))[0];
   need(latest?.status==='completed'&&latest.conclusion==='success','WORLD_CHECKS_'+n);
  }
 }
 return true;
}
export async function verifyIndustryContextReview(m,{env:e,get=githubReadOnly(e.GITHUB_TOKEN),getWorld=route=>industryWorldGet(route,e.GITHUB_TOKEN),execute=false}={}){
 validateIndustryManifest(m);
 need(e.GITHUB_REPOSITORY===FIXED.repo&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&e.GITHUB_SHA===m.osCommit&&e.GITHUB_WORKFLOW_REF===FIXED.repo+'/'+workflow+'@refs/heads/main'&&e.GITHUB_JOB===(execute?'season1-native-industry-protected':'season1-native-industry-preflight')&&/^[1-9][0-9]{0,15}$/u.test(e.GITHUB_RUN_ID??''),'CONTEXT');
 const route=op+'/actions/runs/'+e.GITHUB_RUN_ID,[run,main,environment,branchPolicies]=await Promise.all([get(route),get(op+'/branches/main'),get(op+'/environments/supabase-production'),get(op+'/environments/supabase-production/deployment-branch-policies?per_page=100')]);
 need(main?.name==='main'&&main.commit?.sha===m.osCommit&&String(run.id)===e.GITHUB_RUN_ID&&run.display_title===title(e.SEASON1_MANIFEST_SHA256),'RUN_MAIN_TITLE');
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});need(protection===m.protection,'PROTECTION');
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 await verifyIndustryMergeLineage(m,getWorld);
 need(await verifyIntegratedWorldC(m,getWorld),'ORIGINAL_INTEGRATED_WORLD_REQUIRED');
 await priorExactCNative(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,'Season 1 490 import '+m.sourceAuthorizationSha256);
 await priorExactCNative(get,m.admissionNativeRunId,m.admissionManifestSha256,'Season 1 native admission publication '+m.admissionManifestSha256);
 if(execute){
  need(e.SEASON1_INDUSTRY_PREFLIGHT_PROTECTION===protection,'PREFLIGHT_DRIFT');os.approvals=await get(route+'/approvals');
  verifySeason1NativeApproval({authorizedManifestSha256:e.SEASON1_MANIFEST_SHA256},os,e.SEASON1_MANIFEST_SHA256,title(e.SEASON1_MANIFEST_SHA256));
 }
 return {classification:'SOURCE_ONLY_CONTEXT_REVIEW',protection};
}
export async function sealIndustryUnboundReview(root,m){
 const r=await renderIndustryProtectedReview(root,m);
 need(r.classification==='REVIEW_ONLY_UNBOUND_NOT_EXECUTABLE'&&r.sha256===m.planSqlSha256&&r.sql.includes('INDUSTRY_REVIEW_ONLY_UNBOUND')&&Buffer.byteLength(r.sql)<100000,'EXACT_UNBOUND_PLAN_SEAL');
 return r;
}
