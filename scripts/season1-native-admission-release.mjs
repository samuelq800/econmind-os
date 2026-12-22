/** Source-only native admission release. The existing production environment,
 * exact first-run approval, immutable World PR and imported source receipt
 * are required. No season start, permit publication or new credentials. */
import { readFile, writeFile, appendFile, realpath } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import { RECOVERY, safeManagementDiagnostic } from "./season1-dual-admin-recovery.mjs";
import { githubReadOnly, validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { verifySeason1NativeRun, verifySeason1NativeApproval } from "./world-v2-season1-490-install-review.mjs";
const env=process.env, osPrefix="/repos/"+FIXED.repo;
const worldRepo="samuelq800/econmind-os-world-simulation";
const sha=x=>createHash("sha256").update(x).digest("hex");
const require=(x,code)=>{if(!x)throw Error("NATIVE_ADMISSION_"+code);};
const hex=/^[a-f0-9]{64}$/u, commit=/^[a-f0-9]{40}$/u, id=/^[1-9][0-9]{0,15}$/u;
const workflow=".github/workflows/release-world-v2-schema.yml";
export const action="INSTALL_WORLD_SEASON1_NATIVE_ADMISSION";
export const publishAction="PUBLISH_WORLD_SEASON1_NATIVE_ADMISSION";
const runTitle=(m,digest)=>`Season 1 native admission ${m.purpose===action?'installation':'publication'} ${digest}`;
export function validateAdmissionManifest(m,now=Date.now()) {
 const publishing=m?.purpose===publishAction;
 require(m&&Object.keys(m).length===(publishing?12:10)&&m.schemaVersion==="season1-native-admission-release-v1"&&[action,publishAction].includes(m.purpose)&&
  (!publishing||(id.test(m.installNativeRunId??"")&&Number.isSafeInteger(Number(m.installNativeRunId))&&hex.test(m.installManifestSha256??"")))&&
  [m.osCommit,m.worldCommit,m.worldPrHead].every(x=>commit.test(x??""))&&
  id.test(m.sourceNativeRunId??"")&&Number.isSafeInteger(Number(m.sourceNativeRunId))&&
  [m.sourceAuthorizationSha256,m.renderedSqlSha256,m.protection].every(x=>hex.test(x??""))&&
  typeof m.expiresAt==="string"&&new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt&&
  Date.parse(m.expiresAt)>now&&Date.parse(m.expiresAt)<=now+60*60*1000,"MANIFEST");
 return m;
}
function input() {
 const raw=env.SEASON1_NATIVE_ADMISSION_MANIFEST;
 const m=validateAdmissionManifest(JSON.parse(raw??"null"));
 require(raw===canonical(m)&&sha(raw)===env.SEASON1_MANIFEST_SHA256,"MANIFEST_DIGEST");
 return m;
}
async function worldGet(route) {
 require(/^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/\d+|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(route),"WORLD_ROUTE");
 for(let i=0;i<4;i++){
  const response=await fetch("https://api.github.com"+route,{redirect:"error",signal:AbortSignal.timeout(10000),headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
  if(response.ok)return response.json();
  if(response.status!==403||i===3)throw Error("NATIVE_ADMISSION_WORLD_EVIDENCE_"+response.status);
 }
 throw Error("NATIVE_ADMISSION_WORLD_EVIDENCE");
}
async function nativeContext(m,execute) {
 require(env.GITHUB_REPOSITORY===FIXED.repo&&env.GITHUB_REF==="refs/heads/main"&&env.GITHUB_EVENT_NAME==="workflow_dispatch"&&
  env.GITHUB_RUN_ATTEMPT==="1"&&env.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&env.GITHUB_SHA===m.osCommit&&
  env.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+workflow+"@refs/heads/main"&&
  env.GITHUB_JOB===(execute?"season1-native-admission-protected":"season1-native-admission-preflight")&&id.test(env.GITHUB_RUN_ID??""),"CONTEXT");
 const get=githubReadOnly(env.GITHUB_TOKEN), route=osPrefix+"/actions/runs/"+env.GITHUB_RUN_ID, prior=osPrefix+"/actions/runs/"+m.sourceNativeRunId;
 const [run,main,environment,branchPolicies,sourceRun,sourceApproval,p260,p263]=await Promise.all([
  get(route),get(osPrefix+"/branches/main"),get(osPrefix+"/environments/supabase-production"),get(osPrefix+"/environments/supabase-production/deployment-branch-policies?per_page=100"),
  get(prior),get(prior+"/approvals"),worldGet("/repos/"+worldRepo+"/pulls/260"),worldGet("/repos/"+worldRepo+"/pulls/263")]);
 require(main?.name==="main"&&main.commit.sha===m.osCommit&&String(run.id)===env.GITHUB_RUN_ID,"MAIN");
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 require(protection===m.protection,"PROTECTION");
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 const title=runTitle(m,env.SEASON1_MANIFEST_SHA256);
 require(run.display_title===title,"RUN_TITLE");
 require(sourceRun.status==="completed"&&sourceRun.conclusion==="success"&&sourceRun.run_attempt===1&&
  sourceRun.head_branch==="main"&&sourceRun.event==="workflow_dispatch"&&sourceRun.path===workflow&&
  sourceRun.actor?.id===FIXED.dispatcherId&&sourceRun.triggering_actor?.id===FIXED.dispatcherId&&
  String(sourceRun.id)===m.sourceNativeRunId,"SOURCE_NATIVE_RUN");
 verifySeason1NativeApproval({authorizedManifestSha256:m.sourceAuthorizationSha256},
  {run:sourceRun,approvals:sourceApproval},m.sourceAuthorizationSha256,"Season 1 490 import "+m.sourceAuthorizationSha256);
 if(m.purpose===publishAction){
  const installRoute=osPrefix+"/actions/runs/"+m.installNativeRunId;
  const [installRun,installApprovals]=await Promise.all([get(installRoute),get(installRoute+"/approvals")]);
  require(installRun.status==="completed"&&installRun.conclusion==="success"&&installRun.run_attempt===1&&
    installRun.head_branch==="main"&&installRun.event==="workflow_dispatch"&&installRun.path===workflow&&
    installRun.actor?.id===FIXED.dispatcherId&&installRun.triggering_actor?.id===FIXED.dispatcherId&&
    String(installRun.id)===m.installNativeRunId,"INSTALL_NATIVE_RUN");
  verifySeason1NativeApproval({authorizedManifestSha256:m.installManifestSha256},{run:installRun,approvals:installApprovals},m.installManifestSha256,"Season 1 native admission installation "+m.installManifestSha256);
 }
 require(p260.merged===true&&p260.base?.ref==="main"&&p260.merge_commit_sha===m.worldCommit&&p260.head?.sha===m.worldPrHead&&
  p263.merged===true&&p263.base?.ref==="main"&&commit.test(p263.merge_commit_sha??""),"WORLD_PRS");
 const ancestor=await worldGet("/repos/"+worldRepo+"/compare/"+p263.merge_commit_sha+"..."+m.worldCommit);
 require(ancestor.behind_by===0&&["ahead","identical"].includes(ancestor.status),"WORLD_DEPENDENCY");
 if(execute){
  require(env.SEASON1_ADMISSION_PREFLIGHT_PROTECTION===protection,"PREFLIGHT_DRIFT");
  os.approvals=await get(route+"/approvals");
  verifySeason1NativeApproval({authorizedManifestSha256:env.SEASON1_MANIFEST_SHA256},os,env.SEASON1_MANIFEST_SHA256,title);
 }
 return protection;
}
export function bindSourceGuard(sql,m){
 validateAdmissionManifest(m);
 require(typeof sql==="string"&&sql.startsWith("BEGIN;\n")&&sql.endsWith("COMMIT;"),"REVIEWED_TRANSACTION");
 // Source provenance is bound inside the same transaction, before any DDL.
 const condition=m.purpose===action?
  "to_regclass('world_v2.season1_admission_operator_review') IS NOT NULL":
  "(SELECT count(*) FROM world_v2.season1_admission_operator_review)<>2 OR (SELECT count(DISTINCT evidence_sha256) FROM world_v2.season1_admission_operator_review)<>1 OR (SELECT count(DISTINCT binding_sha256) FROM world_v2.season1_admission_operator_review)<>1";
 const before=`LOCK TABLE world_v2.world_head,world_v2.opening_seed,world_v2.opening_seed_simulation_source,world_v2.runtime_opening_admission IN ACCESS EXCLUSIVE MODE;
DO $native_source$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL
  AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.opening_seed_simulation_source a
 JOIN world_v2.opening_seed s ON s.world_id=a.world_id
 JOIN world_v2.world_head h ON h.world_id=a.world_id
 JOIN world_v2.opening_seed_payload_manifest o ON o.world_id=a.world_id
 WHERE a.native_run_id=${m.sourceNativeRunId} AND a.authorization_manifest_sha256='${m.sourceAuthorizationSha256}'
 AND o.native_run_id=a.native_run_id AND o.authorization_manifest_sha256=a.authorization_manifest_sha256
 AND s.payload_storage='CHUNKED' AND s.canonical_payload IS NULL AND s.seed_fingerprint=a.seed_fingerprint
 AND h.world_version=0 AND h.event_sequence=0 AND o.chunk_count=60 AND o.canonical_bytes=125315740
 AND encode(sha256(convert_to(a.rows_jsonl,'UTF8')),'hex')='${FIXED.data}')
 OR EXISTS(SELECT FROM world_v2.runtime_opening_admission)
 OR (${condition})
 THEN RAISE EXCEPTION 'NATIVE_ADMISSION_SOURCE_OR_BASELINE_REQUIRED'; END IF;
END $native_source$;\n`;
 return "BEGIN;\n"+before+sql.slice("BEGIN;\n".length);
}
async function render(m) {
 require(!env.SUPABASE_ACCESS_TOKEN,"RENDER_NO_PRODUCTION_CREDENTIAL");
 const root=await realpath(path.join(env.RUNNER_TEMP,"world-native-admission"));
 require(root===path.resolve(env.RUNNER_TEMP,"world-native-admission")&&execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===m.worldCommit&&
  !execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"REVIEWED_SOURCE");
 const dir=path.join(root,"database/proposals/season1-native-dual-admission");
 const {admissionInstall,admissionPublish}=await import(pathToFileURL(path.join(dir,"protected-role-plan.mjs")).href);
 const sql=bindSourceGuard(m.purpose===action?admissionInstall(await readFile(path.join(dir,"install.sql"),"utf8")):admissionPublish(),m);
 require(sha(sql)===m.renderedSqlSha256,"RENDERED_SQL_DIGEST");
 await writeFile(path.join(env.RUNNER_TEMP,"native-admission.sql"),sql,{mode:0o600,flag:"wx"});
}
async function management(sql,readOnly=false){
 require(env.SUPABASE_ACCESS_TOKEN,"PRODUCTION_CREDENTIAL");
 const res=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:readOnly})});
 if(!res.ok){console.error(JSON.stringify({httpStatus:res.status,...safeManagementDiagnostic(await res.text())}));throw Error("NATIVE_ADMISSION_REQUEST_FAILED_RECONCILE_READ_ONLY");}
 return res.json();
}
async function run(mode){
 const m=input();
 if(mode==="preflight"){
  const protection=await nativeContext(m,false);
  await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");
  console.log("NATIVE_ADMISSION_PREFLIGHT_OK");
 }else if(mode==="render"){
  await nativeContext(m,true);await render(m);console.log("NATIVE_ADMISSION_RENDER_OK");
 }else if(mode==="execute"){
  await nativeContext(m,true);
  const sql=await readFile(path.join(env.RUNNER_TEMP,"native-admission.sql"),"utf8");
  require(sha(sql)===m.renderedSqlSha256&&Date.parse(m.expiresAt)>Date.now(),"EXACT_APPROVED_SQL");
  // A non-OK or ambiguous response must be reconciled, never replayed.
  await management(sql);
  const result=await management(`select to_regclass('world_v2.season1_admission_operator_review') is not null as installed,
    to_regprocedure('public.get_season1_opening_review()') is not null as review_rpc,
    (select count(*) from world_v2.runtime_opening_admission)=0 as not_admitted,
    (select count(*) from world_v2.runtime_opening_admission where authorization_kind='DUAL_ADMIN_NATIVE')=1 as native_admitted,
    (select count(*) from world_v2.world_writer_lease)=0 as no_lease,
    exists(select from pg_constraint where conrelid='world_v2.runtime_opening_admission'::regclass and conname='season1_block_admission_until_review') as hold;`,true);
  const row=Array.isArray(result)?result[0]:null;
  require(row?.installed===true&&row.review_rpc===true&&row.no_lease===true&&
    (m.purpose===action?(row.not_admitted===true&&row.hold===true):(row.native_admitted===true&&row.hold===false)),"ADMISSION_READBACK");
  console.log(JSON.stringify({status:m.purpose===action?"INSTALLED_AWAIT_DUAL_OPERATOR_READBACK":"ADMISSION_PUBLISHED_AWAIT_INDEPENDENT_READBACK",clockStarted:false}));
 }else throw Error("NATIVE_ADMISSION_MODE");
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 run(process.argv[2]).catch(e=>{console.error(/^NATIVE_ADMISSION_[A-Z0-9_]+$/u.test(e.message)?e.message:"NATIVE_ADMISSION_FAILED_RECONCILE");process.exitCode=1;});
