/** Existing two-admin native protected source/projection release; no clock,
 * no raw artifacts uploaded, no new principal or storage. */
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
import {purpose,publicationPurpose,validateManifest,validateProjectionPublicationManifest,renderProjectionPlan,renderProjectionPublication,sealProjectionPlan} from "./season1-native-projection-plan.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const env=process.env,op="/repos/"+FIXED.repo,wp="/repos/samuelq800/econmind-os-world-simulation",workflow=".github/workflows/release-world-v2-schema.yml";
const need=(ok,c)=>{if(!ok)throw Error("NATIVE_PROJECTION_RELEASE_"+c);};
const title=(p,d)=>"Season 1 native Office projection "+(p===purpose?"source installation ":"document publication ")+d;
const verify=m=>m?.purpose===purpose?validateManifest(m):validateProjectionPublicationManifest(m);
export function readProjectionManifest(raw,digest){
 const m=verify(JSON.parse(raw));
 need(raw===canonical(m)&&sha(raw)===digest,"MANIFEST_DIGEST");return m;
}
export async function verifyWorldProjection(m,get){
 const main=await get(wp+"/branches/main");
 need(main?.name==="main"&&main.commit.sha===m.worldCommit,"WORLD_CURRENT_MAIN");
 const integrated=await verifyIntegratedWorldC(m,get);
 for(const n of integrated?[263]:[263,264]){
  const p=await get(wp+"/pulls/"+n);
  need(p.merged===true&&p.base?.ref==="main"&&/^[a-f0-9]{40}$/u.test(p.merge_commit_sha??"")&&
   (n===263?p.merge_commit_sha==="c184e2b8aed394bb8271a0c594e8477feb3bffb3":p.head?.sha==="6a597f9904818d337f738f180228076265aa733c"),"WORLD_NORMAL_MERGE_"+n);
  const c=await get(wp+"/compare/"+p.merge_commit_sha+"..."+m.worldCommit);
  need(c.behind_by===0&&["ahead","identical"].includes(c.status),"WORLD_ANCESTOR_"+n);
 }
}
export async function verifyProjectionContext(m,{env:e=env,get=githubReadOnly(e.GITHUB_TOKEN),getWorld=publicWorldGet,execute=false}={}){
 verify(m);
 need(e.GITHUB_REPOSITORY===FIXED.repo&&e.GITHUB_REF==="refs/heads/main"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.GITHUB_RUN_ATTEMPT==="1"&&
 e.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&e.GITHUB_SHA===m.osCommit&&e.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+workflow+"@refs/heads/main"&&
 e.GITHUB_JOB===(execute?"season1-native-projection-protected":"season1-native-projection-preflight")&&/^[1-9][0-9]{0,15}$/u.test(e.GITHUB_RUN_ID??""),"CONTEXT");
 const route=op+"/actions/runs/"+e.GITHUB_RUN_ID;
 const [run,main,environment,branchPolicies]=await Promise.all([get(route),get(op+"/branches/main"),get(op+"/environments/supabase-production"),get(op+"/environments/supabase-production/deployment-branch-policies?per_page=100")]);
 need(main?.name==="main"&&main.commit.sha===m.osCommit&&String(run.id)===e.GITHUB_RUN_ID&&run.display_title===title(m.purpose,e.SEASON1_MANIFEST_SHA256),"RUN_MAIN_TITLE");
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,"PROTECTION");
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 await verifyWorldProjection(m,getWorld);
 await priorExactCNative(get,m.sourceNativeRunId,m.sourceAuthorizationSha256,"Season 1 490 import "+m.sourceAuthorizationSha256);
 await priorExactCNative(get,m.admissionNativeRunId,m.admissionManifestSha256,"Season 1 native admission publication "+m.admissionManifestSha256);
 if(m.purpose===publicationPurpose)await priorExactCNative(get,m.projectionNativeRunId,m.projectionManifestSha256,title(purpose,m.projectionManifestSha256));
 if(execute){
  need(e.SEASON1_PROJECTION_PREFLIGHT_PROTECTION===protection,"PREFLIGHT_DRIFT");
  os.approvals=await get(route+"/approvals");
  verifySeason1NativeApproval({authorizedManifestSha256:e.SEASON1_MANIFEST_SHA256},os,e.SEASON1_MANIFEST_SHA256,title(m.purpose,e.SEASON1_MANIFEST_SHA256));
 }
 return protection;
}
export function validateSealedProjection(raw,m){
 const p=JSON.parse(raw),count=m.purpose===purpose?15:70;
 const country=i=>"COUNTRY_"+String(i).padStart(2,"0");
 const ids=m.purpose===purpose?["INSTALL_MANIFEST",...Array.from({length:14},(_,i)=>country(i*5+1)+"_"+country(i*5+5))]:Array.from({length:70},(_,i)=>country(i+1));
 need(raw===canonical(p)&&p.transactions?.length===count&&canonical(p.transactions.map(t=>t.id))===canonical(ids)&&
 p.transactions.every(t=>t.sql.startsWith("BEGIN ISOLATION LEVEL READ COMMITTED;")&&t.sql.endsWith("COMMIT;")&&Buffer.byteLength(t.sql)<1000000)&&
 typeof p.readback==="string"&&p.readback.startsWith("BEGIN ISOLATION LEVEL READ COMMITTED;")&&p.readback.endsWith("COMMIT;")&&Buffer.byteLength(p.readback)<100000,"PLAN_SHAPE");
 return sealProjectionPlan(p,m);
}
export async function sealReviewedProjection(root,dir,m,{requireGit=true}={}){
 const actual=await realpath(root);
 if(requireGit)need(actual===path.resolve(root)&&execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===m.worldCommit&&
 !execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"EXACT_CLEAN_WORLD_CHECKOUT");
 const [manifest,raw]=await Promise.all([readFile(path.join(dir,"manifest.json"),"utf8"),readFile(path.join(dir,"capsules.jsonl"),"utf8")]);
 const plan=m.purpose===purpose?await renderProjectionPlan(actual,manifest,raw,m):renderProjectionPublication(manifest,raw,m);
 return validateSealedProjection(canonical(plan),m);
}
async function management(sql){
 need(env.SUPABASE_ACCESS_TOKEN,"PRODUCTION_CREDENTIAL");
 const r=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:false})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error("NATIVE_PROJECTION_REQUEST_FAILED_RECONCILE_READ_ONLY");}
 await r.json();
}
async function run(mode){
 const m=readProjectionManifest(env.SEASON1_NATIVE_C_MANIFEST,env.SEASON1_MANIFEST_SHA256);
 if(mode==="preflight"){
  const protection=await verifyProjectionContext(m);
  await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");
  console.log("NATIVE_PROJECTION_PREFLIGHT_OK");
 }else if(mode==="render"){
  need(!env.SUPABASE_ACCESS_TOKEN,"RENDER_NO_PRODUCTION_CREDENTIAL");
  await verifyProjectionContext(m,{execute:true});
  const p=await sealReviewedProjection(path.join(env.GITHUB_WORKSPACE,"world-native-projection"),path.join(env.RUNNER_TEMP,"native-projection-private"),m);
  await writeFile(path.join(env.RUNNER_TEMP,"native-projection-plan.json"),canonical(p),{mode:0o600,flag:"wx"});
  console.log("NATIVE_PROJECTION_EXACT_PLAN_RENDER_OK");
 }else if(mode==="execute"){
  await verifyProjectionContext(m,{execute:true});
  const p=validateSealedProjection(await readFile(path.join(env.RUNNER_TEMP,"native-projection-plan.json"),"utf8"),m);
  for(const part of p.transactions){
   need(Date.parse(m.expiresAt)>Date.now(),"EXPIRED_RECONCILE_READ_ONLY");
   try{await management(part.sql);}catch{throw Error("NATIVE_PROJECTION_PARTIAL_OR_UNKNOWN_RECONCILE_READ_ONLY");}
   console.log("NATIVE_PROJECTION_ACCEPTED "+part.id);
  }
  need(Date.parse(m.expiresAt)>Date.now(),"EXPIRED_RECONCILE_READ_ONLY");
  await management(p.readback);
  console.log(m.purpose===purpose?"NATIVE_PROJECTION_EXACT_1120_CAPSULES_READBACK_NO_START":"NATIVE_PROJECTION_EXACT_1120_DOCUMENTS_READBACK_NO_START");
 }else throw Error("NATIVE_PROJECTION_EXPLICIT_MODE_REQUIRED");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv[2]).catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
