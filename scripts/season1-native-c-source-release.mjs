/** Exact protected C source installation. Uses the existing OS native
 * release dispatcher and supabase-production environment, no credential
 * or membership provisioning. Source DDL only: no publication, lease or start. */
import {readFile,writeFile,appendFile,realpath} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {safeManagementDiagnostic} from "./season1-dual-admin-recovery.mjs";
import {githubReadOnly,validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {verifySeason1NativeRun,verifySeason1NativeApproval} from "./world-v2-season1-490-install-review.mjs";
import {confirmation,reviewedC,validateCSourceInstallManifest,bindCSourceInstall} from "./season1-native-c-source-plan.mjs";
const env=process.env,worldRepo="samuelq800/econmind-os-world-simulation",osPrefix="/repos/"+FIXED.repo,worldPrefix="/repos/"+worldRepo;
const workflow=".github/workflows/release-world-v2-schema.yml";
const sha=x=>createHash("sha256").update(x).digest("hex");
const hex=/^[a-f0-9]{64}$/u,commit=/^[a-f0-9]{40}$/u;
const need=(ok,code)=>{if(!ok)throw Error("NATIVE_C_RELEASE_"+code);};
const title=digest=>"Season 1 native C Finance/Social source installation "+digest;
const requiredPRs=Object.freeze({
 260:"3179a849335dcfdfb87f32ac6f7a249433b719ae",
 269:"0ca276dcab68b20c02812e748b51c4ef7a36c537",
 265:"d23653fac3d194543deed0c75a3042d4314ca752",
 279:"a8fe2a3f9882ed40967bcbd78fb9b09b103b3542",
 273:"78b672e5026cfd046d8652dec07bca6f90bc040b",
 278:"3c2e92d82be505193aa0ef3a3749bcd2edcc5be6",
 280:reviewedC.worldReviewHead,
});
export function validateCDispatchManifest(m,now=Date.now()){
 need(m&&Object.keys(m).length===18&&hex.test(m.boundSqlSha256??""),"EXACT_BOUND_SQL_MANIFEST");
 const {boundSqlSha256,...plan}=m;
 validateCSourceInstallManifest(plan,now);
 return m;
}
export function readCDispatchManifest(raw,digest,now=Date.now()){
 const m=validateCDispatchManifest(JSON.parse(raw),now);
 need(raw===canonical(m)&&sha(raw)===digest,"CANONICAL_MANIFEST_DIGEST");
 return m;
}
function plan(m){const {boundSqlSha256,...payload}=m;return payload;}
const input=()=>readCDispatchManifest(env.SEASON1_NATIVE_C_MANIFEST,env.SEASON1_MANIFEST_SHA256);
export async function verifyMergedWorldC(m,get){
 const branch=await get(worldPrefix+"/branches/main");
 need(branch.name==="main"&&branch.commit.sha===m.worldCommit,"WORLD_CURRENT_MAIN");
 const entries=await Promise.all([263,...Object.keys(requiredPRs).map(Number)].map(async n=>[n,await get(worldPrefix+"/pulls/"+n)]));
 for(const [n,p] of entries){
  need(p.merged===true&&p.base?.ref==="main"&&commit.test(p.merge_commit_sha??"")&&
   (n===263?p.merge_commit_sha==="c184e2b8aed394bb8271a0c594e8477feb3bffb3":p.head?.sha===requiredPRs[n]),"WORLD_EXACT_NORMAL_MERGE_"+n);
  const cmp=await get(worldPrefix+"/compare/"+p.merge_commit_sha+"..."+m.worldCommit);
  need(cmp.behind_by===0&&["ahead","identical"].includes(cmp.status),"WORLD_ANCESTOR_"+n);
 }
}
async function worldGet(route){
 need(/^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/\d+|branches\/main|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(route),"WORLD_READ_ROUTE");
 for(let i=0;i<4;i++){
  const r=await fetch("https://api.github.com"+route,{redirect:"error",signal:AbortSignal.timeout(10000),headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
  if(r.ok)return r.json();
  if(r.status!==403||i===3)throw Error("NATIVE_C_RELEASE_WORLD_EVIDENCE_"+r.status);
 }
}
export async function priorExactCNative(get,id,digest,expectedTitle){
 const route=osPrefix+"/actions/runs/"+id;
 const [run,approvals]=await Promise.all([get(route),get(route+"/approvals")]);
 need(String(run.id)===id&&run.status==="completed"&&run.conclusion==="success"&&run.run_attempt===1&&run.path===workflow&&
  run.head_branch==="main"&&run.event==="workflow_dispatch"&&run.actor?.id===FIXED.dispatcherId&&run.triggering_actor?.id===FIXED.dispatcherId,"PRIOR_NATIVE_RUN");
 verifySeason1NativeApproval({authorizedManifestSha256:digest},{run,approvals},digest,expectedTitle);
}
export async function verifyCNativeContext(m,{env:e=env,get=githubReadOnly(e.GITHUB_TOKEN),getWorld=worldGet,execute=false}={}){
 validateCDispatchManifest(m);
 need(e.GITHUB_REPOSITORY===FIXED.repo&&e.GITHUB_REF==="refs/heads/main"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&
  e.GITHUB_RUN_ATTEMPT==="1"&&e.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&e.GITHUB_SHA===m.osCommit&&
  e.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+workflow+"@refs/heads/main"&&e.GITHUB_JOB===(execute?"season1-native-c-source-protected":"season1-native-c-source-preflight")&&/^[1-9][0-9]{0,15}$/u.test(e.GITHUB_RUN_ID??""),"CONTEXT");
 const route=osPrefix+"/actions/runs/"+e.GITHUB_RUN_ID;
 const [run,main,environment,branchPolicies]=await Promise.all([get(route),get(osPrefix+"/branches/main"),get(osPrefix+"/environments/supabase-production"),get(osPrefix+"/environments/supabase-production/deployment-branch-policies?per_page=100")]);
 need(main?.name==="main"&&main.commit.sha===m.osCommit&&String(run.id)===e.GITHUB_RUN_ID&&run.display_title===title(e.SEASON1_MANIFEST_SHA256),"RUN_MAIN_TITLE");
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,"PROTECTION");
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 await verifyMergedWorldC(m,getWorld);
 await priorExactCNative(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,"Season 1 490 import "+m.sourceAuthorizationSha256);
 await priorExactCNative(get,m.admissionNativeRunId,m.admissionManifestSha256,"Season 1 native admission publication "+m.admissionManifestSha256);
 await priorExactCNative(get,m.financeNativeRunId,m.financeManifestSha256,"Season 1 native Finance capacity publication "+m.financeManifestSha256);
 if(execute){
  need(e.SEASON1_C_PREFLIGHT_PROTECTION===protection,"PREFLIGHT_DRIFT");
  os.approvals=await get(route+"/approvals");
  verifySeason1NativeApproval({authorizedManifestSha256:e.SEASON1_MANIFEST_SHA256},os,e.SEASON1_MANIFEST_SHA256,title(e.SEASON1_MANIFEST_SHA256));
 }
 return protection;
}
export async function renderReviewedCSource(root,m,{requireGit=true}={}){
 validateCDispatchManifest(m);
 const actual=await realpath(root);
 if(requireGit)need(actual===path.resolve(root)&&execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===m.worldCommit&&
  !execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"EXACT_CLEAN_WORLD_CHECKOUT");
 const base=path.join(actual,"database/proposals"),helpers=path.join(base,"helpers");
 const {renderFinanceSocialCapacityCompatible}=await import(pathToFileURL(path.join(helpers,"render-finance-social-capacity-compatible.mjs")).href);
 const {renderProtectedCSourceReview}=await import(pathToFileURL(path.join(helpers,"wrap-reviewed-c-source.mjs")).href);
 const source=renderFinanceSocialCapacityCompatible(await readFile(path.join(base,"postwar-finance-social-source-publication.sql"),"utf8"),await readFile(path.join(base,"postwar-finance-social-chunked-opening-header.sql"),"utf8"),
  await readFile(path.join(actual,"config/postwar-genesis/world-bc-capacity-codec-pins.v1.json"),"utf8"));
 const sql=bindCSourceInstall(renderProtectedCSourceReview(m.sourceKind,source),plan(m));
 need(sha(sql)===m.boundSqlSha256,"EXACT_BOUND_SQL_SHA256");
 return sql;
}
async function management(sql,readOnly=false){
 need(env.SUPABASE_ACCESS_TOKEN,"PRODUCTION_CREDENTIAL");
 const response=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:readOnly})});
 if(!response.ok){console.error(JSON.stringify({httpStatus:response.status,...safeManagementDiagnostic(await response.text())}));throw Error("NATIVE_C_RELEASE_REQUEST_FAILED_RECONCILE_READ_ONLY");}
 return response.json();
}
async function run(mode){
 const m=input();
 if(mode==="preflight"){
  const protection=await verifyCNativeContext(m);
  await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");
  console.log("NATIVE_C_SOURCE_PREFLIGHT_OK");
 }else if(mode==="render"){
  need(!env.SUPABASE_ACCESS_TOKEN,"RENDER_NO_PRODUCTION_CREDENTIAL");
  await verifyCNativeContext(m,{execute:true});
  const sql=await renderReviewedCSource(path.join(env.RUNNER_TEMP,"world-native-c-source"),m);
  await writeFile(path.join(env.RUNNER_TEMP,"native-c-source.sql"),sql,{mode:0o600,flag:"wx"});
  console.log("NATIVE_C_SOURCE_RENDER_OK");
 }else if(mode==="execute"){
  await verifyCNativeContext(m,{execute:true});
  const sql=await readFile(path.join(env.RUNNER_TEMP,"native-c-source.sql"),"utf8");
  need(sha(sql)===m.boundSqlSha256&&Date.parse(m.expiresAt)>Date.now(),"EXACT_APPROVED_SQL");
  // Exactly once; ambiguous response must be reconciled independently.
  await management(sql);
  const result=await management(`select
   to_regprocedure('world_v2.publish_postwar_finance_source_bounded(text)') is not null finance_source,
   to_regprocedure('world_v2.publish_postwar_social_source_bounded(text)') is not null social_source,
   exists(select 1 from world_v2.world_head where world_id='${FIXED.worldId}' and world_version=0 and event_sequence=0) as h0,
   not exists(select 1 from world_v2.world_writer_lease where world_id='${FIXED.worldId}') as no_lease,
   not exists(select 1 from world_v2.command_submission where world_id='${FIXED.worldId}') as no_commands;`,true);
  const row=Array.isArray(result)?result[0]:null;
  need(row?.finance_source===true&&row.social_source===true&&row.h0===true&&row.no_lease===true&&row.no_commands===true,"EXACT_READBACK");
  console.log("NATIVE_C_SOURCE_INSTALL_READBACK_OK_NO_PUBLICATION_NO_START");
 }else throw Error("EXPLICIT_NATIVE_C_SOURCE_MODE_REQUIRED");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv[2]).catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
