/** Native protected C source publication. No season start or new role/secret. */
import {readFile,writeFile,appendFile,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {FIXED,canonical} from './season1-dual-admin-atomic-import.mjs';
import {safeManagementDiagnostic} from './season1-dual-admin-recovery.mjs';
import {githubReadOnly,validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {verifyMergedWorldC,priorExactCNative} from './season1-native-c-source-release.mjs';
import {publish,validatePublicationManifest,approvedPublicationPlan} from './season1-native-c-publication-plan.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const env=process.env, osPrefix='/repos/'+FIXED.repo, workflow='.github/workflows/release-world-v2-schema.yml';
const need=(ok,code)=>{if(!ok)throw Error('NATIVE_C_PUBLISH_RELEASE_'+code);};
const title=d=>'Season 1 native C Finance/Social source publication '+d;
const hex=/^[a-f0-9]{64}$/u;
const ids=Array.from({length:70},(_,i)=>'COUNTRY_'+String(i+1).padStart(2,'0'));
export function readPublicationManifest(raw,digest,now=Date.now()){
 const m=validatePublicationManifest(JSON.parse(raw),now);
 need(raw===canonical(m)&&sha(raw)===digest,'EXACT_MANIFEST_DIGEST');return m;
}
async function worldGet(route){
 need(/^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/\d+|branches\/main|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(route),'WORLD_READ_ROUTE');
 for(let i=0;i<4;i++){
  const r=await fetch('https://api.github.com'+route,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if(r.ok)return r.json();if(r.status!==403||i===3)throw Error('NATIVE_C_PUBLISH_WORLD_EVIDENCE_'+r.status);
 }
}
export async function verifyPublicationContext(m,{env:e=env,get=githubReadOnly(e.GITHUB_TOKEN),getWorld=worldGet,execute=false}={}){
 validatePublicationManifest(m);
 need(e.GITHUB_REPOSITORY===FIXED.repo&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_RUN_ATTEMPT==='1'&&
 e.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&e.GITHUB_SHA===m.osCommit&&e.GITHUB_WORKFLOW_REF===FIXED.repo+'/'+workflow+'@refs/heads/main'&&
 e.GITHUB_JOB===(execute?'season1-native-c-publication-protected':'season1-native-c-publication-preflight')&&/^[1-9][0-9]{0,15}$/u.test(e.GITHUB_RUN_ID??''),'CONTEXT');
 const route=osPrefix+'/actions/runs/'+e.GITHUB_RUN_ID;
 const [run,main,environment,branchPolicies]=await Promise.all([get(route),get(osPrefix+'/branches/main'),get(osPrefix+'/environments/supabase-production'),get(osPrefix+'/environments/supabase-production/deployment-branch-policies?per_page=100')]);
 need(main?.name==='main'&&main.commit.sha===m.osCommit&&String(run.id)===e.GITHUB_RUN_ID&&run.display_title===title(e.SEASON1_MANIFEST_SHA256),'RUN_MAIN_TITLE');
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,'PROTECTION');
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 await verifyMergedWorldC(m,getWorld);
 await priorExactCNative(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,'Season 1 490 import '+m.sourceAuthorizationSha256);
 await priorExactCNative(get,m.admissionNativeRunId,m.admissionManifestSha256,'Season 1 native admission publication '+m.admissionManifestSha256);
 await priorExactCNative(get,m.financeNativeRunId,m.financeManifestSha256,'Season 1 native Finance capacity publication '+m.financeManifestSha256);
 await priorExactCNative(get,m.cInstallNativeRunId,m.cInstallManifestSha256,'Season 1 native C Finance/Social source installation '+m.cInstallManifestSha256);
 if(execute){
  need(e.SEASON1_C_PREFLIGHT_PROTECTION===protection,'PREFLIGHT_DRIFT');os.approvals=await get(route+'/approvals');
  verifySeason1NativeApproval({authorizedManifestSha256:e.SEASON1_MANIFEST_SHA256},os,e.SEASON1_MANIFEST_SHA256,title(e.SEASON1_MANIFEST_SHA256));
 }
 return protection;
}
export function validateSealedPlan(raw,m){
 need(sha(raw)===m.planSha256,'EXACT_PLAN_DIGEST');
 const p=JSON.parse(raw);
 need(raw===canonical(p)&&p.purpose===publish&&Array.isArray(p.transactions)&&p.transactions.length===70&&canonical(p.transactions.map(t=>t.id))===canonical(ids)&&
 p.transactions.every(t=>hex.test(t.sha256)&&t.sha256===sha(t.sql)&&t.sql.startsWith('BEGIN ISOLATION LEVEL READ COMMITTED;')&&t.sql.endsWith('COMMIT;')&&Buffer.byteLength(t.sql)<900000)&&
 typeof p.readback==='string'&&p.readback.startsWith('BEGIN ISOLATION LEVEL READ COMMITTED;')&&p.readback.endsWith('COMMIT;')&&Buffer.byteLength(p.readback)<100000,'PLAN_SHAPE');
 return p;
}
export async function renderReviewedPublication(root,docsPath,m,{requireGit=true}={}){
 const actual=await realpath(root);
 if(requireGit)need(actual===path.resolve(root)&&execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===m.worldCommit&&
 !execFileSync('git',['-C',root,'status','--porcelain=v1','--untracked-files=all'],{encoding:'utf8'}).trim(),'EXACT_CLEAN_WORLD_CHECKOUT');
 const rawManifest=await readFile(path.join(actual,'config/postwar-genesis/finance-social-source-manifest.beneficial-child.v1.json'),'utf8');
 const docs=JSON.parse(await readFile(docsPath,'utf8'));
 return validateSealedPlan(canonical(approvedPublicationPlan(rawManifest,docs,m)),m);
}
async function management(sql){
 need(env.SUPABASE_ACCESS_TOKEN,'PRODUCTION_CREDENTIAL');
 const response=await fetch('https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query',{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{Authorization:'Bearer '+env.SUPABASE_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query:sql,read_only:false})});
 if(!response.ok){console.error(JSON.stringify({httpStatus:response.status,...safeManagementDiagnostic(await response.text())}));throw Error('NATIVE_C_PUBLISH_RECONCILE_READ_ONLY');}
 // No raw production payload or receipt text in workflow logs.
 await response.json();
}
const input=()=>readPublicationManifest(env.SEASON1_NATIVE_C_MANIFEST,env.SEASON1_MANIFEST_SHA256);
async function run(mode){
 const m=input();
 if(mode==='preflight'){
  const protection=await verifyPublicationContext(m);
  await appendFile(env.GITHUB_OUTPUT,'environment=supabase-production\nprotection='+protection+'\n');
  console.log('NATIVE_C_PUBLICATION_PREFLIGHT_OK');
 }else if(mode==='render'){
  need(!env.SUPABASE_ACCESS_TOKEN,'RENDER_NO_PRODUCTION_CREDENTIAL');
  await verifyPublicationContext(m,{execute:true});
  const p=await renderReviewedPublication(path.join(env.GITHUB_WORKSPACE,'world-native-c-publication'),path.join(env.RUNNER_TEMP,'c-publication-countries.json'),m);
  await writeFile(path.join(env.RUNNER_TEMP,'native-c-publication-plan.json'),canonical(p),{mode:0o600,flag:'wx'});
  console.log('NATIVE_C_PUBLICATION_70_EXACT_RENDER_OK');
 }else if(mode==='execute'){
  await verifyPublicationContext(m,{execute:true});
  const p=validateSealedPlan(await readFile(path.join(env.RUNNER_TEMP,'native-c-publication-plan.json'),'utf8'),m);
  for(const part of p.transactions){
   need(Date.parse(m.expiresAt)>Date.now(),'EXPIRED_RECONCILE');
   // First ambiguous/failed country stops the release. No retries or auto-resets.
   try{await management(part.sql);}catch{throw Error('NATIVE_C_PUBLICATION_PARTIAL_OR_UNKNOWN_RECONCILE_READ_ONLY');}
   console.log('NATIVE_C_PUBLICATION_COUNTRY_ACCEPTED '+part.id);
  }
  need(Date.parse(m.expiresAt)>Date.now(),'EXPIRED_RECONCILE');
  // Exact scoped comparison with all temporary edges restored. No persistent writes.
  await management(p.readback);
  console.log('NATIVE_C_PUBLICATION_70_COMMITTED_EXACT_COMPARE_AWAIT_INDEPENDENT_READBACK_NO_START');
 }else throw Error('EXPLICIT_NATIVE_C_PUBLICATION_MODE_REQUIRED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv[2]).catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
