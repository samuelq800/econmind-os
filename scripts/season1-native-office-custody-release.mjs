/** Only the existing protected native release may execute the exact bound
 * schema-only Office custody install. Never issue economic originals or start. */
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
import {worldEvidenceRoute,verifyIntegratedWorldC} from "./season1-native-integrated-world-review.mjs";
import {officeActions,validateOfficeCustodyManifest,renderOfficeCustodyInstall,officeCustodyReadback} from "./season1-native-office-custody-plan.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const env=process.env,op="/repos/"+FIXED.repo,wp="/repos/samuelq800/econmind-os-world-simulation",workflow=".github/workflows/release-world-v2-schema.yml";
const need=(ok,c)=>{if(!ok)throw Error("NATIVE_OFFICE_CUSTODY_RELEASE_"+c);};
const title=(m,digest)=>"Season 1 native "+officeActions[m.purpose].kind+" custody installation "+digest;
export function readOfficeCustodyManifest(raw,digest,now=Date.now()){
 const m=validateOfficeCustodyManifest(JSON.parse(raw),now);
 need(raw===canonical(m)&&sha(raw)===digest,"MANIFEST_DIGEST");return m;
}
export function officeWorldEvidenceRoute(route){
 const extras=Object.values(officeActions).flatMap(c=>[wp+"/pulls/"+c.pr+"/reviews?per_page=100",wp+"/actions/runs?head_sha="+c.head+"&event=pull_request&per_page=100"]);
 return extras.includes(route)||worldEvidenceRoute(route);
}
export async function officeWorldGet(route,token=env.GITHUB_TOKEN,request=fetch,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 need(officeWorldEvidenceRoute(route)&&typeof token==="string"&&token.length>0&&!/\s/u.test(token),"FIXED_READ_ROUTE_TOKEN");
 for(let attempt=0;attempt<4;attempt++){
  const r=await request("https://api.github.com"+route,{method:"GET",redirect:"error",signal:AbortSignal.timeout(10000),headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",Authorization:"Bearer "+token}});
  if(r.ok){need(!r.headers?.get("link")?.includes('rel="next"'),"PAGINATION_UNVERIFIED");return r.json();}
  if(r.status!==403||attempt===3||r.headers?.get("x-ratelimit-remaining")==="0")throw Error("NATIVE_OFFICE_CUSTODY_WORLD_EVIDENCE_"+r.status);
  const hint=r.headers?.get("retry-after"),ms=hint?(/^\d+$/u.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now()):0;
  need(Number.isFinite(ms)&&ms<=2000,"WORLD_RETRY_BUDGET");
  await pause(Math.max([250,500,1000][attempt],ms,0));
 }
}
export async function verifyOfficeCustodyWorld(m,get){
 const c=officeActions[validateOfficeCustodyManifest(m).purpose];
 const main=await get(wp+"/branches/main");
 need(main?.name==="main"&&main.commit.sha===m.worldCommit,"WORLD_CURRENT_MAIN");
 need(await verifyIntegratedWorldC(m,get),"ORIGINAL_INTEGRATED_WORLD_REQUIRED");
 const p=await get(wp+"/pulls/"+c.pr);
 need(p.merged===true&&p.base?.ref==="main"&&p.head?.sha===c.head&&/^[a-f0-9]{40}$/u.test(p.merge_commit_sha??""),"WORLD_OFFICE_NORMAL_MERGE");
 const [cmp,reviews,ci]=await Promise.all([get(wp+"/compare/"+p.merge_commit_sha+"..."+m.worldCommit),get(wp+"/pulls/"+c.pr+"/reviews?per_page=100"),get(wp+"/actions/runs?head_sha="+c.head+"&event=pull_request&per_page=100")]);
 need(cmp.behind_by===0&&["ahead","identical"].includes(cmp.status),"WORLD_OFFICE_ANCESTRY");
 const decisions=Array.isArray(reviews)?reviews.filter(r=>r.user?.id===FIXED.reviewerId&&["APPROVED","CHANGES_REQUESTED","DISMISSED"].includes(r.state)).sort((a,b)=>Number(b.id)-Number(a.id)):[];
 need(decisions[0]?.state==="APPROVED"&&decisions[0].commit_id===c.head,"WORLD_OFFICE_INDEPENDENT_REVIEW");
 need(Array.isArray(ci?.workflow_runs),"WORLD_OFFICE_CHECKS");
 for(const name of [c.ci,"V09 PostgreSQL candidate"]){
  const latest=ci.workflow_runs.filter(r=>r.name===name&&r.head_sha===c.head&&r.event==="pull_request").sort((a,b)=>Number(b.id)-Number(a.id))[0];
  need(latest?.status==="completed"&&latest.conclusion==="success","WORLD_OFFICE_CHECKS");
 }
}
export async function verifyOfficeCustodyContext(m,{env:e=env,get=githubReadOnly(e.GITHUB_TOKEN),getWorld=route=>officeWorldGet(route,e.GITHUB_TOKEN),execute=false}={}){
 validateOfficeCustodyManifest(m);
 need(e.GITHUB_REPOSITORY===FIXED.repo&&e.GITHUB_REF==="refs/heads/main"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.GITHUB_RUN_ATTEMPT==="1"&&e.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&e.GITHUB_SHA===m.osCommit&&e.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+workflow+"@refs/heads/main"&&e.GITHUB_JOB===(execute?"season1-native-office-custody-protected":"season1-native-office-custody-preflight")&&/^[1-9][0-9]{0,15}$/u.test(e.GITHUB_RUN_ID??""),"CONTEXT");
 const route=op+"/actions/runs/"+e.GITHUB_RUN_ID;
 const [run,main,environment,branchPolicies]=await Promise.all([get(route),get(op+"/branches/main"),get(op+"/environments/supabase-production"),get(op+"/environments/supabase-production/deployment-branch-policies?per_page=100")]);
 need(main?.name==="main"&&main.commit.sha===m.osCommit&&String(run.id)===e.GITHUB_RUN_ID&&run.display_title===title(m,e.SEASON1_MANIFEST_SHA256),"RUN_MAIN_TITLE");
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,"PROTECTION");
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 await verifyOfficeCustodyWorld(m,getWorld);
 await priorExactCNative(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,"Season 1 490 import "+m.sourceAuthorizationSha256);
 await priorExactCNative(get,m.admissionNativeRunId,m.admissionManifestSha256,"Season 1 native admission publication "+m.admissionManifestSha256);
 if(execute){
  need(e.SEASON1_OFFICE_CUSTODY_PREFLIGHT_PROTECTION===protection,"PREFLIGHT_DRIFT");
  os.approvals=await get(route+"/approvals");
  verifySeason1NativeApproval({authorizedManifestSha256:e.SEASON1_MANIFEST_SHA256},os,e.SEASON1_MANIFEST_SHA256,title(m,e.SEASON1_MANIFEST_SHA256));
 }
 return protection;
}
export async function sealOfficeCustodyPlan(root,m,{requireGit=true}={}){
 const actual=await realpath(root);
 if(requireGit)need(actual===path.resolve(root)&&execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===m.worldCommit&&!execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"EXACT_CLEAN_WORLD_CHECKOUT");
 const sql=await renderOfficeCustodyInstall(actual,m);
 need(sha(sql)===m.planSqlSha256&&Buffer.byteLength(sql)<100000,"EXACT_PLAN_SQL_SHA");return sql;
}
async function management(sql,readOnly=false){
 need(env.SUPABASE_ACCESS_TOKEN,"PRODUCTION_CREDENTIAL");
 const r=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(120000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:readOnly})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error("NATIVE_OFFICE_CUSTODY_REQUEST_FAILED_RECONCILE_READ_ONLY");}
 return r.json();
}
const input=()=>readOfficeCustodyManifest(env.SEASON1_NATIVE_OFFICE_CUSTODY_MANIFEST,env.SEASON1_MANIFEST_SHA256);
async function run(mode){
 const m=input();
 if(mode==="preflight"){
  const protection=await verifyOfficeCustodyContext(m);
  await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");
  console.log("NATIVE_OFFICE_CUSTODY_PREFLIGHT_OK");
 }else if(mode==="render"){
  need(!env.SUPABASE_ACCESS_TOKEN,"RENDER_NO_PRODUCTION_CREDENTIAL");
  await verifyOfficeCustodyContext(m,{execute:true});
  const sql=await sealOfficeCustodyPlan(path.join(env.GITHUB_WORKSPACE,"world-native-office-custody"),m);
  await writeFile(path.join(env.RUNNER_TEMP,"native-office-custody-plan.sql"),sql,{mode:0o600,flag:"wx"});
  console.log("NATIVE_OFFICE_CUSTODY_EXACT_RENDER_OK");
 }else if(mode==="execute"){
  await verifyOfficeCustodyContext(m,{execute:true});
  const sql=await readFile(path.join(env.RUNNER_TEMP,"native-office-custody-plan.sql"),"utf8");
  need(sha(sql)===m.planSqlSha256&&Buffer.byteLength(sql)<100000&&Date.parse(m.expiresAt)>Date.now(),"EXACT_APPROVED_SQL");
  await management(sql);
  const r=await management(officeCustodyReadback(m),true);
  need(r?.length===1&&["catalog","nologin","no_create","h0","no_lease","no_commands","no_events","no_seats"].every(k=>r[0]?.[k]===true),"POSTREADBACK");
  console.log("NATIVE_OFFICE_CUSTODY_SCHEMA_INSTALLED_NO_SOURCE_NO_START");
 }else throw Error("NATIVE_OFFICE_CUSTODY_RELEASE_MODE");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv[2]).catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
