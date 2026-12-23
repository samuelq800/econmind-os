/** One protected PREOPEN schema installation. Uses the reviewed original
 * owner transaction with its bridge splice before revocation. No ticket,
 * LOGIN, credentials, registration, lease, player entry, or season start. */
import {readFile,writeFile,appendFile,realpath} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {RECOVERY,safeManagementDiagnostic} from "./season1-dual-admin-recovery.mjs";
import {githubReadOnly,validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {verifySeason1NativeRun,verifySeason1NativeApproval} from "./world-v2-season1-490-install-review.mjs";
export const purpose="INSTALL_WORLD_SEASON1_NATIVE_PREOPEN";
const env=process.env,wf=".github/workflows/release-world-v2-schema.yml",prefix="/repos/"+FIXED.repo;
const world="samuelq800/econmind-os-world-simulation";
const sha=x=>createHash("sha256").update(x).digest("hex");
const need=(ok,c)=>{if(!ok)throw Error("NATIVE_PREOPEN_"+c);};
const hex=/^[a-f0-9]{64}$/u,commit=/^[a-f0-9]{40}$/u;
const runId=x=>/^[1-9][0-9]{0,15}$/u.test(x??"")&&Number.isSafeInteger(Number(x));
const source="database/proposals/preopen-owner/registered-preopen.sql";
const bridge="database/proposals/continuous-owner/preopen-bridge.sql";
export const sourceSha="b7af2d0822516242e8f0b252725172fffc3a8dd50e83274a7115040fd958a594";
export const bridgeSha="24797efb935bb623a7a2f57b0b7ba6562f70b8008c63dd2bf979e0c69a7b5438";
const title=digest=>"Season 1 native PREOPEN schema installation "+digest;
export function validatePreopenManifest(m,now=Date.now()){
 need(m&&Object.keys(m).length===19&&m.schemaVersion==="season1-native-preopen-install-v1"&&m.purpose===purpose&&
 [m.osCommit,m.worldCommit,m.world260Head,m.world269Head].every(x=>commit.test(x??""))&&
 [m.sourceNativeRunId,m.admissionNativeRunId,m.financeNativeRunId].every(runId)&&
 [m.sourceAuthorizationSha256,m.admissionManifestSha256,m.financeManifestSha256,m.capacityDigest,m.planSha256,m.protection].every(x=>hex.test(x??""))&&
 /^ADMISSION_[A-F0-9]{64}$/u.test(m.admissionRef??"")&&m.sourceSqlSha256===sourceSha&&m.bridgeSqlSha256===bridgeSha&&
 typeof m.expiresAt==="string"&&Number.isFinite(Date.parse(m.expiresAt))&&new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt&&
 Date.parse(m.expiresAt)>now&&Date.parse(m.expiresAt)<=now+3600000,"MANIFEST");
 return m;
}
function manifest(){
 const raw=env.SEASON1_NATIVE_PREOPEN_MANIFEST,m=validatePreopenManifest(JSON.parse(raw??"null"));
 need(raw===canonical(m)&&sha(raw)===env.SEASON1_MANIFEST_SHA256,"MANIFEST_DIGEST");
 return m;
}
export async function worldGet(route,token=env.GITHUB_TOKEN,request=fetch,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 need(/^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/(?:260|263|269)|branches\/main|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(route),"WORLD_ROUTE");
 need(typeof token==="string"&&token.length>0&&!/\s/u.test(token),"WORLD_TOKEN");
 for(let attempt=0;attempt<4;attempt++){
  const r=await request("https://api.github.com"+route,{method:"GET",redirect:"error",signal:AbortSignal.timeout(10000),headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",Authorization:"Bearer "+token}});
  if(r.ok)return r.json();
  if(r.status!==403||attempt===3)throw Error("NATIVE_PREOPEN_WORLD_EVIDENCE_"+r.status);
  // Respect explicit throttling. Do not retry a spent primary quota or
  // an above-budget Retry-After; the release must fail closed instead.
  if(r.headers?.get("x-ratelimit-remaining")==="0")throw Error("NATIVE_PREOPEN_WORLD_EVIDENCE_403");
  const hint=r.headers?.get("retry-after");
  const backoff=[250,500,1000][attempt];
  let retryAfterMs=0;
  if(hint!==null&&hint!==undefined){
   retryAfterMs=/^\d+$/u.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now();
   if(!Number.isFinite(retryAfterMs)||retryAfterMs>2000)throw Error("NATIVE_PREOPEN_WORLD_EVIDENCE_403");
  }
  await pause(Math.max(backoff,retryAfterMs,0));
 }
 throw Error("NATIVE_PREOPEN_WORLD_EVIDENCE_403");
}
async function successfulApproved(get,id,digest,expectedTitle){
 const url=prefix+"/actions/runs/"+id;
 const [run,approvals]=await Promise.all([get(url),get(url+"/approvals")]);
 need(String(run.id)===id&&run.status==="completed"&&run.conclusion==="success"&&run.run_attempt===1&&run.path===wf&&run.head_branch==="main"&&
 run.event==="workflow_dispatch"&&run.actor?.id===FIXED.dispatcherId&&run.triggering_actor?.id===FIXED.dispatcherId,"PRIOR_NATIVE_RUN");
 verifySeason1NativeApproval({authorizedManifestSha256:digest},{run,approvals},digest,expectedTitle);
}
async function native(m,execute){
 need(env.GITHUB_REPOSITORY===FIXED.repo&&env.GITHUB_REF==="refs/heads/main"&&env.GITHUB_EVENT_NAME==="workflow_dispatch"&&env.GITHUB_RUN_ATTEMPT==="1"&&
 env.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&env.GITHUB_SHA===m.osCommit&&env.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+wf+"@refs/heads/main"&&
 env.GITHUB_JOB===(execute?"season1-native-preopen-protected":"season1-native-preopen-preflight")&&runId(env.GITHUB_RUN_ID),"CONTEXT");
 const get=githubReadOnly(env.GITHUB_TOKEN),route=prefix+"/actions/runs/"+env.GITHUB_RUN_ID,wp="/repos/"+world;
 const [run,main,environment,branchPolicies,wm,p260,p263,p269]=await Promise.all([
 get(route),get(prefix+"/branches/main"),get(prefix+"/environments/supabase-production"),get(prefix+"/environments/supabase-production/deployment-branch-policies?per_page=100"),
 worldGet(wp+"/branches/main"),worldGet(wp+"/pulls/260"),worldGet(wp+"/pulls/263"),worldGet(wp+"/pulls/269")]);
 need(main.name==="main"&&main.commit.sha===m.osCommit&&String(run.id)===env.GITHUB_RUN_ID&&run.display_title===title(env.SEASON1_MANIFEST_SHA256),"RUN_MAIN");
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,"PROTECTION");
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:wf},os);
 need(wm.name==="main"&&wm.commit.sha===m.worldCommit&&p260.head?.sha===m.world260Head&&p269.head?.sha===m.world269Head,"WORLD_CURRENT_HEAD");
 for(const p of [p260,p263,p269]){
  need(p.merged===true&&p.base?.ref==="main"&&commit.test(p.merge_commit_sha??""),"WORLD_PRS");
  const c=await worldGet(wp+"/compare/"+p.merge_commit_sha+"..."+m.worldCommit);
  need(c.behind_by===0&&["ahead","identical"].includes(c.status),"WORLD_DEPENDENCY");
 }
 await successfulApproved(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,"Season 1 490 import "+m.sourceAuthorizationSha256);
 await successfulApproved(get,m.admissionNativeRunId,m.admissionManifestSha256,"Season 1 native admission publication "+m.admissionManifestSha256);
 await successfulApproved(get,m.financeNativeRunId,m.financeManifestSha256,"Season 1 native Finance capacity publication "+m.financeManifestSha256);
 if(execute){
 need(env.SEASON1_PREOPEN_PREFLIGHT_PROTECTION===protection,"PREFLIGHT_DRIFT");
 os.approvals=await get(route+"/approvals");
 verifySeason1NativeApproval({authorizedManifestSha256:env.SEASON1_MANIFEST_SHA256},os,env.SEASON1_MANIFEST_SHA256,title(env.SEASON1_MANIFEST_SHA256));
 }
 return protection;
}
const splice="reset role;\nrevoke create on schema world_v2 from world_v2_preopen_owner;";
const initialSql="begin;\n";
function actualGuard(m){
 return `SET LOCAL search_path=pg_catalog,pg_temp;
 LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
 DO $native_preopen$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL AND
 encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id)
 JOIN world_v2.world_head h USING(world_id) WHERE a.world_id='${FIXED.worldId}' AND a.seed_id='${FIXED.seedId}' AND a.seed_fingerprint='${FIXED.seedFingerprint}' AND a.admission_ref='${m.admissionRef}' AND a.authorization_kind='DUAL_ADMIN_NATIVE'
 AND s.native_run_id=${m.sourceNativeRunId} AND s.authorization_manifest_sha256='${m.sourceAuthorizationSha256}'
 AND h.world_version=0 AND h.event_sequence=0 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='${FIXED.data}')
 OR EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}') OR EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}') OR EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${FIXED.worldId}') OR EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${FIXED.worldId}')
 OR to_regclass('world_v2.preopen_ticket') IS NOT NULL OR to_regrole('world_v2_preopen_owner') IS NOT NULL
 THEN RAISE EXCEPTION 'NATIVE_PREOPEN_ACTUAL_BASELINE_REQUIRED';END IF;
 END $native_preopen$;
 `;
}
const admissionMarker="set local role world_v2_admission_owner;\n";
const financeMarker="set local role world_v2_finance_budget_source_owner;\n";
function admissionGuard(m){
 return `DO $native_preopen_admission$ BEGIN
 IF current_user<>'world_v2_admission_owner' OR session_user<>'postgres' THEN RAISE EXCEPTION 'NATIVE_PREOPEN_ADMISSION_OWNER_REQUIRED';END IF;
 PERFORM 1 FROM world_v2.runtime_admission_publication_permit p WHERE p.world_id='${FIXED.worldId}' AND 'ADMISSION_'||upper(p.authorization_sha256)='${m.admissionRef}' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NATIVE_PREOPEN_ADMISSION_PERMIT_REQUIRED';END IF;
 IF NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.runtime_admission_publication_permit p
 ON a.admission_ref='ADMISSION_'||upper(p.authorization_sha256) AND a.world_id=p.world_id
 WHERE a.world_id='${FIXED.worldId}' AND a.admission_ref='${m.admissionRef}' AND p.seed_id=a.seed_id AND p.seed_fingerprint=a.seed_fingerprint AND p.model_version=a.model_version AND p.replay_binding=a.replay_binding AND p.authorization_kind=a.authorization_kind AND a.admitted_at_real>=p.valid_from AND a.admitted_at_real<p.valid_until AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation v WHERE v.authorization_id=p.authorization_id)) THEN RAISE EXCEPTION 'NATIVE_PREOPEN_ACTIVE_ADMISSION_REQUIRED';END IF;
 END $native_preopen_admission$;\n`;
}
function financeGuard(m){
 return `DO $native_preopen_finance$ BEGIN
 IF current_user<>'world_v2_finance_budget_source_owner' OR session_user<>'postgres' THEN RAISE EXCEPTION 'NATIVE_PREOPEN_FINANCE_OWNER_REQUIRED';END IF;
 PERFORM 1 FROM world_v2.finance_budget_capacity_original c WHERE c.world_id='${FIXED.worldId}' ORDER BY c.country_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NATIVE_PREOPEN_FINANCE_ORIGINAL_REQUIRED';END IF;
 IF NOT EXISTS(SELECT FROM world_v2.finance_budget_capacity_original c WHERE c.world_id='${FIXED.worldId}' AND c.admission_ref='${m.admissionRef}'
 GROUP BY c.world_id HAVING count(*)=70 AND array_agg(c.country_id ORDER BY c.country_id)=array(SELECT 'COUNTRY_'||lpad(i::text,2,'0') FROM generate_series(1,70)i)
 AND encode(sha256(convert_to(jsonb_agg(jsonb_build_array(c.country_id,c.source_sha256) order by c.country_id)::text,'UTF8')),'hex')='${m.capacityDigest}'
 AND bool_and(c.seed_fingerprint='${FIXED.seedFingerprint}' AND c.canonical_seed_sha256='${RECOVERY.seedSha256}' AND c.source_sha256=encode(sha256(convert_to(c.source_text,'UTF8')),'hex')))
 OR EXISTS(SELECT FROM world_v2.finance_budget_capacity_revocation v JOIN world_v2.finance_budget_capacity_original c USING(capacity_ref) WHERE c.admission_ref='${m.admissionRef}') THEN RAISE EXCEPTION 'NATIVE_PREOPEN_EXACT_FINANCE_REQUIRED';END IF;
 END $native_preopen_finance$;\n`;
}
export function renderPreopenInstall(base,extra,m){
 validatePreopenManifest(m);
 need(sha(base)===sourceSha&&sha(extra)===bridgeSha,"SOURCE_BYTES");
 need(base.split(splice).length===2&&base.split(initialSql).length===2&&base.split(admissionMarker).length===2&&base.split(financeMarker).length===2&&base.trimEnd().endsWith("commit;"),"EXACT_SPLICE");
 // Callback is required: SQL regexes contain JS replacement metacharacters.
 return base.replace(initialSql,()=>"BEGIN ISOLATION LEVEL READ COMMITTED;\n"+actualGuard(m)).replace(admissionMarker,()=>admissionMarker+admissionGuard(m)).replace(financeMarker,()=>financeMarker+financeGuard(m)).replace(splice,()=>extra+
 "\nDO $preopen_empty$ BEGIN IF EXISTS(SELECT FROM world_v2.preopen_registration) OR EXISTS(SELECT FROM world_v2.preopen_lease_fact) THEN RAISE EXCEPTION 'NATIVE_PREOPEN_UNEXPECTED_AUTHORITY';END IF;END $preopen_empty$;\n"+splice);
}
const readback="select to_regclass('world_v2.preopen_ticket') is not null as installed,to_regprocedure('world_v2.inspect_continuous_preopen_predecessor(text,text,boolean)') is not null as bridge,(select count(*) from pg_roles where rolname in ('world_v2_preopen_owner','world_v2_preopen_release','world_v2_preopen_writer','world_v2_preopen_fact','world_v2_preopen_state') and not rolcanlogin)=5 as no_login,not exists(select from pg_auth_members where roleid='world_v2_preopen_owner'::regrole or member='world_v2_preopen_owner'::regrole) as owner_isolated,(select count(*) from world_v2.preopen_ticket)=0 as no_ticket,(select count(*) from world_v2.world_writer_lease)=0 as no_lease";
async function render(m){
 need(!env.SUPABASE_ACCESS_TOKEN,"RENDER_NO_PRODUCTION_CREDENTIAL");
 const root=await realpath(path.join(env.RUNNER_TEMP,"world-native-preopen"));
 need(root===path.resolve(env.RUNNER_TEMP,"world-native-preopen")&&execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===m.worldCommit&&
 !execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"SOURCE");
 const sql=renderPreopenInstall(await readFile(path.join(root,source),"utf8"),await readFile(path.join(root,bridge),"utf8"),m);
 const bytes=canonical({purpose,sql,sha256:sha(sql),readback});
 need(sha(bytes)===m.planSha256,"PLAN_DIGEST");
 await writeFile(path.join(env.RUNNER_TEMP,"native-preopen-plan.json"),bytes,{mode:0o600,flag:"wx"});
}
async function management(sql,ro=false){
 need(env.SUPABASE_ACCESS_TOKEN,"PRODUCTION_CREDENTIAL");
 const r=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(120000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:ro})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error("NATIVE_PREOPEN_UNKNOWN_RECONCILE_READ_ONLY");}
 return r.json();
}
async function run(mode){
 const m=manifest();
 if(mode==="preflight"){
 const protection=await native(m,false);
 await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");
 console.log("NATIVE_PREOPEN_PREFLIGHT_OK");
 }else if(mode==="render"){await native(m,true);await render(m);console.log("NATIVE_PREOPEN_RENDER_OK");}
 else if(mode==="execute"){
 await native(m,true);
 const raw=await readFile(path.join(env.RUNNER_TEMP,"native-preopen-plan.json"),"utf8"),p=JSON.parse(raw);
 need(sha(raw)===m.planSha256&&p.purpose===purpose&&sha(p.sql)===p.sha256&&p.readback===readback&&Buffer.byteLength(p.sql)<100000,"PLAN_DIGEST");
 need(Date.parse(m.expiresAt)>Date.now(),"EXPIRED");
 await management(p.sql);
 const actual=await management(p.readback,true);
 need(actual?.length===1&&["installed","bridge","no_login","owner_isolated","no_ticket","no_lease"].every(k=>actual[0]?.[k]===true),"READBACK");
 console.log("NATIVE_PREOPEN_SCHEMA_INSTALLED_NO_TICKET_NO_LEASE_NO_START");
 }else throw Error("NATIVE_PREOPEN_MODE");
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)run(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1;});
