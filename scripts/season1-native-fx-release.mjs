/** Existing native protected release; adopted day-one FX only. */
import {readFile,writeFile,appendFile,realpath} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {safeManagementDiagnostic} from "./season1-dual-admin-recovery.mjs";
import {githubReadOnly,validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {verifySeason1NativeRun,verifySeason1NativeApproval} from "./world-v2-season1-490-install-review.mjs";
import {priorExactCNative} from "./season1-native-c-source-release.mjs";
import {publicWorldGet,verifyIntegratedWorldC} from "./season1-native-integrated-world-review.mjs";
import {install,publish,reviewHead,validateFxManifest,renderFxInstall,bindFxPublication} from "./season1-native-fx-release-plan.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const env=process.env,op="/repos/"+FIXED.repo,wp="/repos/samuelq800/econmind-os-world-simulation",workflow=".github/workflows/release-world-v2-schema.yml";
const need=(ok,c)=>{if(!ok)throw Error("NATIVE_FX_RELEASE_"+c);};
const title=(purpose,digest)=>"Season 1 native day-one FX "+(purpose===install?"installation ":"publication ")+digest;
export function readFxManifest(raw,digest,now=Date.now()){
 const m=validateFxManifest(JSON.parse(raw),now);
 need(raw===canonical(m)&&sha(raw)===digest,"MANIFEST_DIGEST");return m;
}
export async function verifyFxWorld(m,get){
 const main=await get(wp+"/branches/main");
 need(main?.name==="main"&&main.commit.sha===m.worldCommit,"WORLD_CURRENT_MAIN");
 const integrated=await verifyIntegratedWorldC(m,get);
 for(const n of integrated?[263]:[263,272]){
  const p=await get(wp+"/pulls/"+n);
  need(p.merged===true&&p.base?.ref==="main"&&/^[a-f0-9]{40}$/u.test(p.merge_commit_sha??"")&&
   (n===263?p.merge_commit_sha==="c184e2b8aed394bb8271a0c594e8477feb3bffb3":p.head?.sha===reviewHead),"WORLD_NORMAL_MERGE_"+n);
  const cmp=await get(wp+"/compare/"+p.merge_commit_sha+"..."+m.worldCommit);
  need(cmp.behind_by===0&&["ahead","identical"].includes(cmp.status),"WORLD_ANCESTOR_"+n);
 }
}
export async function verifyFxContext(m,{env:e=env,get=githubReadOnly(e.GITHUB_TOKEN),getWorld=publicWorldGet,execute=false}={}){
 validateFxManifest(m);
 need(e.GITHUB_REPOSITORY===FIXED.repo&&e.GITHUB_REF==="refs/heads/main"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.GITHUB_RUN_ATTEMPT==="1"&&
 e.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&e.GITHUB_SHA===m.osCommit&&e.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+workflow+"@refs/heads/main"&&
 e.GITHUB_JOB===(execute?"season1-native-fx-protected":"season1-native-fx-preflight")&&/^[1-9][0-9]{0,15}$/u.test(e.GITHUB_RUN_ID??""),"CONTEXT");
 const route=op+"/actions/runs/"+e.GITHUB_RUN_ID;
 const [run,main,environment,branchPolicies]=await Promise.all([get(route),get(op+"/branches/main"),get(op+"/environments/supabase-production"),get(op+"/environments/supabase-production/deployment-branch-policies?per_page=100")]);
 need(main?.name==="main"&&main.commit.sha===m.osCommit&&String(run.id)===e.GITHUB_RUN_ID&&run.display_title===title(m.purpose,e.SEASON1_MANIFEST_SHA256),"RUN_MAIN_TITLE");
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,"PROTECTION");
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 await verifyFxWorld(m,getWorld);
 await priorExactCNative(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,"Season 1 490 import "+m.sourceAuthorizationSha256);
 await priorExactCNative(get,m.admissionNativeRunId,m.admissionManifestSha256,"Season 1 native admission publication "+m.admissionManifestSha256);
 if(m.purpose===publish)await priorExactCNative(get,m.fxInstallNativeRunId,m.fxInstallManifestSha256,title(install,m.fxInstallManifestSha256));
 if(execute){
  need(e.SEASON1_FX_PREFLIGHT_PROTECTION===protection,"PREFLIGHT_DRIFT");
  os.approvals=await get(route+"/approvals");
  verifySeason1NativeApproval({authorizedManifestSha256:e.SEASON1_MANIFEST_SHA256},os,e.SEASON1_MANIFEST_SHA256,title(m.purpose,e.SEASON1_MANIFEST_SHA256));
 }
 return protection;
}
export async function sealFxReviewedPlan(root,docPath,m,{requireGit=true}={}){
 const actual=await realpath(root);
 if(requireGit)need(actual===path.resolve(root)&&execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===m.worldCommit&&
 !execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"EXACT_CLEAN_WORLD_CHECKOUT");
 const sql=m.purpose===install?await renderFxInstall(actual,m):bindFxPublication(await readFile(docPath,"utf8"),m);
 need(sha(sql)===m.planSqlSha256,"EXACT_PLAN_SQL_SHA");return sql;
}
async function management(sql,readOnly=false){
 need(env.SUPABASE_ACCESS_TOKEN,"PRODUCTION_CREDENTIAL");
 const r=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:readOnly})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error("NATIVE_FX_REQUEST_FAILED_RECONCILE_READ_ONLY");}
 return r.json();
}
const input=()=>readFxManifest(env.SEASON1_NATIVE_FX_MANIFEST,env.SEASON1_MANIFEST_SHA256);
async function run(mode){
 const m=input();
 if(mode==="preflight"){
  const protection=await verifyFxContext(m);
  await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");
  console.log("NATIVE_FX_PREFLIGHT_OK");
 }else if(mode==="render"){
  need(!env.SUPABASE_ACCESS_TOKEN,"RENDER_NO_PRODUCTION_CREDENTIAL");
  await verifyFxContext(m,{execute:true});
  const sql=await sealFxReviewedPlan(path.join(env.GITHUB_WORKSPACE,"world-native-fx"),path.join(env.RUNNER_TEMP,"native-fx-publication.json"),m);
  await writeFile(path.join(env.RUNNER_TEMP,"native-fx-plan.sql"),sql,{mode:0o600,flag:"wx"});console.log("NATIVE_FX_EXACT_RENDER_OK");
 }else if(mode==="execute"){
  await verifyFxContext(m,{execute:true});
  const sql=await readFile(path.join(env.RUNNER_TEMP,"native-fx-plan.sql"),"utf8");
  need(sha(sql)===m.planSqlSha256&&Date.parse(m.expiresAt)>Date.now(),"EXACT_APPROVED_SQL");
  // One approved request; ambiguous results require independent reconciliation.
  await management(sql);
  const r=await management(`SELECT
  to_regprocedure('world_v2.publish_postwar_day_one_fx_originals(text)') IS NOT NULL AS source,
  EXISTS(SELECT FROM world_v2.world_head WHERE world_id='${FIXED.worldId}' AND world_version=0 AND event_sequence=0) AS h0,
  NOT EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}') AS no_lease,
  NOT EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}') AS no_commands`,true);
  need(r?.[0]?.source===true&&r[0].h0===true&&r[0].no_lease===true&&r[0].no_commands===true,"POSTREADBACK");
  console.log(m.purpose===install?"NATIVE_FX_SOURCE_DDL_INSTALLED_NO_START":"NATIVE_FX_EXACT_70_ADOPTED_QUOTES_COMMITTED_AWAIT_INDEPENDENT_READBACK_NO_START");
 }else throw Error("NATIVE_FX_RELEASE_MODE");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv[2]).catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
