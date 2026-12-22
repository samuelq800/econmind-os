/** Existing protected OS workflow; only A-proven legacy Finance/Social adapter
 * activation. No new data, owner, account, approval or start. */
import {readFile,writeFile,appendFile,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {FIXED,canonical} from './season1-dual-admin-atomic-import.mjs';
import {safeManagementDiagnostic} from './season1-dual-admin-recovery.mjs';
import {githubReadOnly,validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {priorExactCNative} from './season1-native-c-source-release.mjs';
import {action,refs,validateLegacyManifest,sealLegacySourcePlan} from './season1-native-legacy-source-plan.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const env=process.env,osPrefix='/repos/'+FIXED.repo,worldPrefix='/repos/samuelq800/econmind-os-world-simulation',workflow='.github/workflows/release-world-v2-schema.yml';
const need=(ok,code)=>{if(!ok)throw Error('NATIVE_LEGACY_RELEASE_'+code);};
const title=d=>'Season 1 native legacy Finance/Social adapter installation '+d;
export function readLegacyManifest(raw,digest,now=Date.now()){
 const m=validateLegacyManifest(JSON.parse(raw),now);need(raw===canonical(m)&&sha(raw)===digest,'MANIFEST_DIGEST');return m;
}
async function worldGet(route){
 need(/^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/\d+|branches\/main|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(route),'WORLD_ROUTE');
 for(let i=0;i<4;i++){
  const r=await fetch('https://api.github.com'+route,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if(r.ok)return r.json();if(r.status!==403||i===3)throw Error('NATIVE_LEGACY_WORLD_EVIDENCE_'+r.status);
 }
}
export async function verifyLegacyWorld(m,get){
 const main=await get(worldPrefix+'/branches/main');
 need(main.name==='main'&&main.commit.sha===m.worldCommit,'WORLD_CURRENT_MAIN');
 for(const n of [263,265,279]){
  const p=await get(worldPrefix+'/pulls/'+n);
  need(p.merged===true&&p.base?.ref==='main'&&/^[a-f0-9]{40}$/u.test(p.merge_commit_sha??'')&&(n===263?p.merge_commit_sha==='c184e2b8aed394bb8271a0c594e8477feb3bffb3':p.head?.sha===refs[n]),'WORLD_EXACT_NORMAL_MERGE_'+n);
  const cmp=await get(worldPrefix+'/compare/'+p.merge_commit_sha+'...'+m.worldCommit);
  need(cmp.behind_by===0&&['ahead','identical'].includes(cmp.status),'WORLD_ANCESTRY_'+n);
 }
}
export async function verifyLegacyContext(m,{env:e=env,get=githubReadOnly(e.GITHUB_TOKEN),getWorld=worldGet,execute=false}={}){
 validateLegacyManifest(m);
 need(e.GITHUB_REPOSITORY===FIXED.repo&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_RUN_ATTEMPT==='1'&&
 e.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&e.GITHUB_SHA===m.osCommit&&e.GITHUB_WORKFLOW_REF===FIXED.repo+'/'+workflow+'@refs/heads/main'&&
 e.GITHUB_JOB===(execute?'season1-native-legacy-protected':'season1-native-legacy-preflight')&&/^[1-9][0-9]{0,15}$/u.test(e.GITHUB_RUN_ID??''),'CONTEXT');
 const route=osPrefix+'/actions/runs/'+e.GITHUB_RUN_ID;
 const [run,main,environment,branchPolicies]=await Promise.all([get(route),get(osPrefix+'/branches/main'),get(osPrefix+'/environments/supabase-production'),get(osPrefix+'/environments/supabase-production/deployment-branch-policies?per_page=100')]);
 need(main?.name==='main'&&main.commit.sha===m.osCommit&&String(run.id)===e.GITHUB_RUN_ID&&run.display_title===title(e.SEASON1_MANIFEST_SHA256),'RUN_MAIN_TITLE');
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,'PROTECTION');
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 await verifyLegacyWorld(m,getWorld);
 await priorExactCNative(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,'Season 1 490 import '+m.sourceAuthorizationSha256);
 if(execute){need(e.SEASON1_LEGACY_PREFLIGHT_PROTECTION===protection,'PREFLIGHT_DRIFT');os.approvals=await get(route+'/approvals');verifySeason1NativeApproval({authorizedManifestSha256:e.SEASON1_MANIFEST_SHA256},os,e.SEASON1_MANIFEST_SHA256,title(e.SEASON1_MANIFEST_SHA256));}
 return protection;
}
export async function renderReviewedLegacy(root,m,{requireGit=true}={}){
 const actual=await realpath(root);
 if(requireGit)need(actual===path.resolve(root)&&execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===m.worldCommit&&
 !execFileSync('git',['-C',root,'status','--porcelain=v1','--untracked-files=all'],{encoding:'utf8'}).trim(),'EXACT_CLEAN_WORLD_CHECKOUT');
 return sealLegacySourcePlan(actual,m);
}
async function management(sql,readOnly=false){
 need(env.SUPABASE_ACCESS_TOKEN,'PRODUCTION_CREDENTIAL');
 const r=await fetch('https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query',{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{Authorization:'Bearer '+env.SUPABASE_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query:sql,read_only:readOnly})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error('NATIVE_LEGACY_REQUEST_FAILED_RECONCILE_READ_ONLY');}
 return r.json();
}
const input=()=>readLegacyManifest(env.SEASON1_NATIVE_C_MANIFEST,env.SEASON1_MANIFEST_SHA256);
async function run(mode){
 const m=input();
 if(mode==='preflight'){
  const protection=await verifyLegacyContext(m);
  await appendFile(env.GITHUB_OUTPUT,'environment=supabase-production\nprotection='+protection+'\n');console.log('NATIVE_LEGACY_PREFLIGHT_OK');
 }else if(mode==='render'){
  need(!env.SUPABASE_ACCESS_TOKEN,'RENDER_NO_PRODUCTION_CREDENTIAL');
  await verifyLegacyContext(m,{execute:true});const sql=await renderReviewedLegacy(path.join(env.RUNNER_TEMP,'world-native-legacy'),m);
  await writeFile(path.join(env.RUNNER_TEMP,'native-legacy-plan.sql'),sql,{mode:0o600,flag:'wx'});console.log('NATIVE_LEGACY_EXACT_RENDER_OK');
 }else if(mode==='execute'){
  await verifyLegacyContext(m,{execute:true});const sql=await readFile(path.join(env.RUNNER_TEMP,'native-legacy-plan.sql'),'utf8');
  need(sha(sql)===m.planSqlSha256&&Date.parse(m.expiresAt)>Date.now(),'EXACT_PLAN_SQL');
  await management(sql);
  const r=await management(`SELECT
   (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid IN('world_v2.finance_budget_policy_original'::regclass,'world_v2.social_operating_source_registration'::regclass) AND t.tgname='aa_chunked_legacy_guard' AND t.tgenabled='O' AND t.tgfoid=to_regprocedure('world_v2.guard_chunked_legacy_source_publication()'))=2 AS adapters,
   EXISTS(SELECT FROM pg_trigger WHERE tgname='aa_chunked_projection_preactivation_guard' AND tgenabled='O' AND tgfoid=to_regprocedure('world_v2.reject_unconverted_chunked_publication()')) AS projection_hold,
   EXISTS(SELECT FROM world_v2.world_head WHERE world_id='${FIXED.worldId}' AND world_version=0 AND event_sequence=0) AS h0,
   NOT EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}') AS no_lease,
   NOT EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}') AS no_commands`,true);
  need(r?.[0]?.adapters===true&&r[0].projection_hold===true&&r[0].h0===true&&r[0].no_lease===true&&r[0].no_commands===true,'POSTREADBACK');
  console.log('NATIVE_LEGACY_EXACT_TWO_ADAPTER_GUARDS_INSTALLED_PROJECTION_HOLD_PRESERVED_NO_START');
 }else throw Error('NATIVE_LEGACY_MODE');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv[2]).catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
