/** Finite native Finance capacity release. Existing protected production
 * environment only; render reviewed World artifacts without production
 * credentials, then execute bounded exact transactions once. No lease/start. */
import { readFile,writeFile,appendFile,realpath } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { FIXED,canonical } from "./season1-dual-admin-atomic-import.mjs";
import { RECOVERY,safeManagementDiagnostic } from "./season1-dual-admin-recovery.mjs";
import { githubReadOnly,validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { verifySeason1NativeRun,verifySeason1NativeApproval } from "./world-v2-season1-490-install-review.mjs";
export const install="INSTALL_WORLD_SEASON1_NATIVE_FINANCE_CAPACITY";
export const publish="PUBLISH_WORLD_SEASON1_NATIVE_FINANCE_CAPACITY";
const env=process.env,prefix="/repos/"+FIXED.repo,world="samuelq800/econmind-os-world-simulation";
const wf=".github/workflows/release-world-v2-schema.yml";
const sha=x=>createHash("sha256").update(x).digest("hex");
const need=(ok,c)=>{if(!ok)throw Error("NATIVE_FINANCE_"+c);};
const hex=/^[a-f0-9]{64}$/u,commit=/^[a-f0-9]{40}$/u,id=/^[1-9][0-9]{0,15}$/u;
const runId=x=>id.test(x??"")&&Number.isSafeInteger(Number(x));
const readyRef=/^ADMISSION_[A-F0-9]{64}$/u;
const countries=Array.from({length:70},(_,i)=>"COUNTRY_"+String(i+1).padStart(2,"0"));
const title=(m,digest)=>"Season 1 native Finance capacity "+(m.purpose===install?"installation ":"publication ")+digest;
export function validateFinanceManifest(m,now=Date.now()){
 const publishing=m?.purpose===publish;
 need(m&&Object.keys(m).length===(publishing?15:13)&&m.schemaVersion==="season1-native-finance-release-v1"&&[install,publish].includes(m.purpose)&&
  [m.osCommit,m.worldCommit,m.worldPrHead].every(x=>commit.test(x??""))&&
  [m.sourceNativeRunId,m.admissionNativeRunId].every(runId)&&readyRef.test(m.admissionRef??"")&&
  [m.sourceAuthorizationSha256,m.admissionManifestSha256,m.planSha256,m.protection].every(x=>hex.test(x??""))&&
  (!publishing||(runId(m.financeInstallNativeRunId)&&hex.test(m.financeInstallManifestSha256??"")))&&
  typeof m.expiresAt==="string"&&Number.isFinite(Date.parse(m.expiresAt))&&new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt&&
  Date.parse(m.expiresAt)>now&&Date.parse(m.expiresAt)<=now+60*60*1000,"MANIFEST");
 return m;
}
function manifest(){
 const raw=env.SEASON1_NATIVE_FINANCE_MANIFEST;
 const m=validateFinanceManifest(JSON.parse(raw??"null"));
 need(raw===canonical(m)&&sha(raw)===env.SEASON1_MANIFEST_SHA256,"MANIFEST_DIGEST");
 return m;
}
// Use the existing short-lived, read-only workflow token for the fixed
// public World evidence routes instead of repeatedly using exhausted
// anonymous runner quotas. No new scopes, redirect, or cached evidence.
export async function worldGet(route,token=env.GITHUB_TOKEN,request=fetch,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 need(/^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/(?:260|263)|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(route),"WORLD_ROUTE");
 need(typeof token==="string"&&token.length>0&&!/\s/u.test(token),"WORLD_TOKEN");
 for(let attempt=0;attempt<4;attempt++){
  const r=await request("https://api.github.com"+route,{method:"GET",redirect:"error",signal:AbortSignal.timeout(10000),headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",Authorization:"Bearer "+token}});
  if(r.ok)return r.json();
  if(r.status!==403||attempt===3)throw Error("NATIVE_FINANCE_WORLD_EVIDENCE_"+r.status);
  // Respect explicit throttling. Do not retry a spent primary quota or
  // an above-budget Retry-After; the release must fail closed instead.
  if(r.headers?.get("x-ratelimit-remaining")==="0")throw Error("NATIVE_FINANCE_WORLD_EVIDENCE_403");
  const hint=r.headers?.get("retry-after");
  const backoff=[250,500,1000][attempt];
  let retryAfterMs=0;
  if(hint!==null&&hint!==undefined){
   retryAfterMs=/^\d+$/u.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now();
   if(!Number.isFinite(retryAfterMs)||retryAfterMs>2000)throw Error("NATIVE_FINANCE_WORLD_EVIDENCE_403");
  }
  await pause(Math.max(backoff,retryAfterMs,0));
 }
 throw Error("NATIVE_FINANCE_WORLD_EVIDENCE_403");
}
async function successfulApproved(get,runId,digest,expectedTitle){
 const route=prefix+"/actions/runs/"+runId;
 const [run,approvals]=await Promise.all([get(route),get(route+"/approvals")]);
 need(String(run.id)===runId&&run.status==="completed"&&run.conclusion==="success"&&run.run_attempt===1&&run.path===wf&&run.head_branch==="main"&&
  run.event==="workflow_dispatch"&&run.actor?.id===FIXED.dispatcherId&&run.triggering_actor?.id===FIXED.dispatcherId,"PRIOR_NATIVE_RUN");
 verifySeason1NativeApproval({authorizedManifestSha256:digest},{run,approvals},digest,expectedTitle);
}
async function native(m,execute){
 need(env.GITHUB_REPOSITORY===FIXED.repo&&env.GITHUB_REF==="refs/heads/main"&&env.GITHUB_EVENT_NAME==="workflow_dispatch"&&env.GITHUB_RUN_ATTEMPT==="1"&&
  env.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&env.GITHUB_SHA===m.osCommit&&env.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+wf+"@refs/heads/main"&&
  env.GITHUB_JOB===(execute?"season1-native-finance-protected":"season1-native-finance-preflight")&&runId(env.GITHUB_RUN_ID),"CONTEXT");
 const get=githubReadOnly(env.GITHUB_TOKEN),route=prefix+"/actions/runs/"+env.GITHUB_RUN_ID;
 const [run,main,environment,branchPolicies,p260,p263]=await Promise.all([
  get(route),get(prefix+"/branches/main"),get(prefix+"/environments/supabase-production"),get(prefix+"/environments/supabase-production/deployment-branch-policies?per_page=100"),
  worldGet("/repos/"+world+"/pulls/260"),worldGet("/repos/"+world+"/pulls/263")]);
 need(main.name==="main"&&main.commit.sha===m.osCommit&&String(run.id)===env.GITHUB_RUN_ID&&run.display_title===title(m,env.SEASON1_MANIFEST_SHA256),"RUN_MAIN");
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,"PROTECTION");
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:wf},os);
 need(p260.merged===true&&p260.base?.ref==="main"&&p260.merge_commit_sha===m.worldCommit&&p260.head?.sha===m.worldPrHead&&
  p263.merged===true&&p263.base?.ref==="main"&&commit.test(p263.merge_commit_sha??""),"WORLD_PRS");
 const compared=await worldGet("/repos/"+world+"/compare/"+p263.merge_commit_sha+"..."+m.worldCommit);
 need(compared.behind_by===0&&["ahead","identical"].includes(compared.status),"WORLD_DEPENDENCY");
 await successfulApproved(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,"Season 1 490 import "+m.sourceAuthorizationSha256);
 await successfulApproved(get,m.admissionNativeRunId,m.admissionManifestSha256,"Season 1 native admission publication "+m.admissionManifestSha256);
 if(m.purpose===publish)await successfulApproved(get,m.financeInstallNativeRunId,m.financeInstallManifestSha256,"Season 1 native Finance capacity installation "+m.financeInstallManifestSha256);
 if(execute){
  need(env.SEASON1_FINANCE_PREFLIGHT_PROTECTION===protection,"PREFLIGHT_DRIFT");
  os.approvals=await get(route+"/approvals");
  verifySeason1NativeApproval({authorizedManifestSha256:env.SEASON1_MANIFEST_SHA256},os,env.SEASON1_MANIFEST_SHA256,title(m,env.SEASON1_MANIFEST_SHA256));
 }
 return protection;
}
function actualAdmissionGuard(m){
 return `DO $native_finance$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL AND
 encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id)
 JOIN world_v2.world_head h USING(world_id) WHERE a.admission_ref='${m.admissionRef}' AND a.authorization_kind='DUAL_ADMIN_NATIVE'
 AND s.native_run_id=${m.sourceNativeRunId} AND s.authorization_manifest_sha256='${m.sourceAuthorizationSha256}'
 AND h.world_version=0 AND h.event_sequence=0 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='${FIXED.data}')
 OR EXISTS(SELECT FROM world_v2.world_writer_lease) OR EXISTS(SELECT FROM world_v2.command_submission) OR EXISTS(SELECT FROM world_v2.authoritative_event)
 THEN RAISE EXCEPTION 'NATIVE_FINANCE_ACTUAL_ADMISSION_REQUIRED';END IF;
 END $native_finance$;\n`;
}
export function bindFinanceInstall(sql,m){
 validateFinanceManifest(m);
 need(m.purpose===install&&sql.startsWith("BEGIN;\n")&&sql.endsWith("COMMIT;"),"INSTALL_TRANSACTION");
 return "BEGIN;\nLOCK TABLE world_v2.world_head,world_v2.runtime_opening_admission,world_v2.opening_seed_simulation_source IN SHARE ROW EXCLUSIVE MODE;\n"+actualAdmissionGuard(m)+
 "DO $fresh$ BEGIN IF to_regclass('world_v2.finance_budget_capacity_original') IS NOT NULL THEN RAISE EXCEPTION 'NATIVE_FINANCE_INSTALL_UNKNOWN_RECONCILE'; END IF;END $fresh$;\n"+sql.slice("BEGIN;\n".length);
}
async function render(m){
 need(!env.SUPABASE_ACCESS_TOKEN,"RENDER_NO_PRODUCTION_CREDENTIAL");
 const root=await realpath(path.join(env.RUNNER_TEMP,"world-native-finance"));
 need(root===path.resolve(env.RUNNER_TEMP,"world-native-finance")&&execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===m.worldCommit&&
 !execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"SOURCE");
 const dir=path.join(root,"database/proposals/season1-native-dual-admission");
 const role=await import(pathToFileURL(path.join(dir,"protected-role-plan.mjs")).href);
 const plan=await import(pathToFileURL(path.join(dir,"capacity-plan.mjs")).href);
 let transactions,readback;
 if(m.purpose===install){
  const sql=role.financeInstall(await readFile(path.join(dir,"../finance-budget-capacity-source.sql"),"utf8"),await readFile(path.join(dir,"capacity-review.sql"),"utf8"),await readFile(path.join(dir,"capacity-capsule.sql"),"utf8"));
  transactions=[{id:"INSTALL",sql:bindFinanceInstall(sql,m)}];
  readback="select to_regclass('world_v2.finance_budget_capacity_original') is not null as installed,(select count(*) from world_v2.finance_budget_capacity_original)=0 as empty,to_regprocedure('world_v2.publish_season1_finance_capacity_capsule(text,text,text)') is not null as publisher,(select count(*) from world_v2.world_writer_lease)=0 as no_lease";
 }else{
  const zip=path.join(env.RUNNER_TEMP,"world-finance-opening.zip");
  need(sha(await readFile(zip))==="2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72","ARCHIVE");
  const capsulesPath=path.join(env.RUNNER_TEMP,"world-finance-capsules.json");
  execFileSync("python3",[path.join(dir,"build-capacity-capsules.py"),zip,capsulesPath],{stdio:"pipe"});
  const capsules=JSON.parse(await readFile(capsulesPath,"utf8"));
  need(canonical(Object.keys(capsules).sort())===canonical(countries),"ROSTER");
  transactions=countries.map(id=>({id,sql:role.financeCountry(id,m.admissionRef,capsules[id])}));
  readback=plan.capacityReadback(m.admissionRef);
 }
 const rendered=validatePlan({purpose:m.purpose,transactions:transactions.map(x=>({...x,sha256:sha(x.sql)})),readback},m);
 const bytes=canonical(rendered);
 need(sha(bytes)===m.planSha256,"PLAN_DIGEST");
 await writeFile(path.join(env.RUNNER_TEMP,"native-finance-plan.json"),bytes,{mode:0o600,flag:"wx"});
}
async function management(sql,readOnly=false){
 need(env.SUPABASE_ACCESS_TOKEN,"PRODUCTION_CREDENTIAL");
 const r=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(120000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:readOnly})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error("NATIVE_FINANCE_UNKNOWN_RECONCILE_READ_ONLY");}
 return r.json();
}
export function validatePlan(plan,m){
 need(plan?.purpose===m.purpose&&Array.isArray(plan.transactions)&&typeof plan.readback==="string","PLAN");
 const ids=m.purpose===install?["INSTALL"]:countries;
 need(canonical(plan.transactions.map(x=>x.id))===canonical(ids)&&plan.transactions.every(x=>typeof x.sql==="string"&&sha(x.sql)===x.sha256&&
  (m.purpose===install?/^begin;/iu:/^begin isolation level read committed;/iu).test(x.sql)&&/commit;\s*$/iu.test(x.sql)&&Buffer.byteLength(x.sql)<(m.purpose===install?1000000:20000)),"EXACT_TRANSACTIONS");
 return plan;
}
async function run(mode){
 const m=manifest();
 if(mode==="preflight"){
  const protection=await native(m,false);
  await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");
  console.log("NATIVE_FINANCE_PREFLIGHT_OK");
 }else if(mode==="render"){
  await native(m,true);await render(m);console.log("NATIVE_FINANCE_RENDER_OK");
 }else if(mode==="execute"){
  await native(m,true);
  const raw=await readFile(path.join(env.RUNNER_TEMP,"native-finance-plan.json"),"utf8");
  need(sha(raw)===m.planSha256,"PLAN_DIGEST");
  const plan=validatePlan(JSON.parse(raw),m);
  if(m.purpose===publish){
   const baseline=await management("select (select count(*) from world_v2.finance_budget_capacity_original)=0 as empty,(select count(*) from world_v2.world_writer_lease)=0 as no_lease",true);
   need(baseline?.[0]?.empty===true&&baseline?.[0]?.no_lease===true,"FINANCE_PARTIAL_OR_LIVE_RECONCILE");
  }
  let done=0;
  for(const part of plan.transactions){
   need(Date.parse(m.expiresAt)>Date.now(),"EXPIRY_RECONCILE_READ_ONLY");
   try{await management(part.sql);}catch{throw Error("NATIVE_FINANCE_UNKNOWN_RECONCILE_READ_ONLY");}
   done++;console.log(JSON.stringify({status:"ACCEPTED",id:part.id,completed:done}));
  }
  const r=await management(plan.readback,true);
  if(m.purpose===install){
   need(r?.[0]?.installed===true&&r?.[0]?.empty===true&&r?.[0]?.publisher===true&&r?.[0]?.no_lease===true,"INSTALL_READBACK");
  }else{
   const e=r?.[0]?.evidence;
   need(e?.countryCount===70&&e.exactRoster===true&&e.exactBindings===true&&e.admissionActive===true&&e.revoked===false&&Object.keys(e.rawSourceHashes??{}).length===70,"CAPACITY_READBACK");
  }
  console.log(JSON.stringify({status:"COMMITTED_AWAIT_INDEPENDENT_READBACK",transactions:done,clockStarted:false}));
 }else throw Error("NATIVE_FINANCE_MODE");
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 run(process.argv[2]).catch(e=>{console.error(/^NATIVE_FINANCE_[A-Z0-9_]+$/u.test(e.message)?e.message:"NATIVE_FINANCE_FAILED_RECONCILE");process.exitCode=1;});
