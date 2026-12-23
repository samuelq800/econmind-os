/** Reviewed native H0 Social startup/prefix/licence/match source release.
 * Existing two-admin protected chain, no live business command or clock. */
import {readFile,writeFile,appendFile,realpath} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {safeManagementDiagnostic} from "./season1-dual-admin-recovery.mjs";
import {githubReadOnly,validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {verifySeason1NativeRun,verifySeason1NativeApproval} from "./world-v2-season1-490-install-review.mjs";
import {priorExactCNative,verifyMergedWorldC} from "./season1-native-c-source-release.mjs";
import {publicWorldGet,verifyIntegratedWorldC} from "./season1-native-integrated-world-review.mjs";
import {action,validateSocialManifest,renderSocialSourcePlan,sealSocialSourcePlan} from "./season1-native-social-release-plan.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const env=process.env,op="/repos/"+FIXED.repo,wp="/repos/samuelq800/econmind-os-world-simulation",workflow=".github/workflows/release-world-v2-schema.yml";
const need=(x,c)=>{if(!x)throw Error("NATIVE_SOCIAL_RELEASE_"+c);};
const title=d=>"Season 1 native Social source installation and publication "+d;
export function readSocialManifest(raw,digest){
 const m=validateSocialManifest(JSON.parse(raw));
 need(raw===canonical(m)&&sha(raw)===digest,"MANIFEST_DIGEST");return m;
}
export async function verifyMergedSocial(m,get){
 await verifyMergedWorldC(m,get);
 if(await verifyIntegratedWorldC(m,get))return;
 const expected={274:"e8ec2b1610311d22bfd3f25e21d9065e9a519891",276:"06a29360b8dab2383d29a80c87f40e7842db4f93",277:"f51c0687c8d43e3fc79f5430292c2067b1e0565b"};
 for(const [n,sha] of Object.entries(expected)){
  const p=await get(wp+"/pulls/"+n);
  need(p.merged===true&&p.base?.ref==="main"&&p.head?.sha===sha&&/^[a-f0-9]{40}$/u.test(p.merge_commit_sha??""),"WORLD_NORMAL_MERGE_"+n);
  const c=await get(wp+"/compare/"+p.merge_commit_sha+"..."+m.worldCommit);
  need(c.behind_by===0&&["ahead","identical"].includes(c.status),"WORLD_ANCESTOR_"+n);
 }
}
export async function verifySocialContext(m,{env:e=env,get=githubReadOnly(e.GITHUB_TOKEN),getWorld=publicWorldGet,execute=false}={}){
 validateSocialManifest(m);
 need(e.GITHUB_REPOSITORY===FIXED.repo&&e.GITHUB_REF==="refs/heads/main"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.GITHUB_RUN_ATTEMPT==="1"&&
 e.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&e.GITHUB_SHA===m.osCommit&&e.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+workflow+"@refs/heads/main"&&
 e.GITHUB_JOB===(execute?"season1-native-social-protected":"season1-native-social-preflight")&&/^[1-9][0-9]{0,15}$/u.test(e.GITHUB_RUN_ID??""),"CONTEXT");
 const route=op+"/actions/runs/"+e.GITHUB_RUN_ID;
 const [run,main,environment,branchPolicies]=await Promise.all([get(route),get(op+"/branches/main"),get(op+"/environments/supabase-production"),get(op+"/environments/supabase-production/deployment-branch-policies?per_page=100")]);
 need(main?.name==="main"&&main.commit.sha===m.osCommit&&String(run.id)===e.GITHUB_RUN_ID&&run.display_title===title(e.SEASON1_MANIFEST_SHA256),"RUN_MAIN_TITLE");
 const protection=validateProtection(environment,branchPolicies,{environmentId:FIXED.envId});
 need(protection===m.protection,"PROTECTION");
 const os={run,mainCommit:main.commit.sha,environment,branchPolicies};
 verifySeason1NativeRun({osCommit:m.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:workflow},os);
 await verifyMergedSocial(m,getWorld);
 for(const [id,digest,label] of [
 [m.sourceNativeRunId,m.sourceAuthorizationSha256,"Season 1 490 import"],
 [m.admissionNativeRunId,m.admissionManifestSha256,"Season 1 native admission publication"],
 [m.financeNativeRunId,m.financeManifestSha256,"Season 1 native Finance capacity publication"],
 [m.cPublicationNativeRunId,m.cPublicationManifestSha256,"Season 1 native C Finance/Social source publication"],
 [m.projectionPublicationNativeRunId,m.projectionPublicationManifestSha256,"Season 1 native Office projection document publication"]])
  await priorExactCNative(get,id,digest,label+" "+digest);
 if(execute){
  need(e.SEASON1_SOCIAL_PREFLIGHT_PROTECTION===protection,"PREFLIGHT_DRIFT");
  os.approvals=await get(route+"/approvals");
  verifySeason1NativeApproval({authorizedManifestSha256:e.SEASON1_MANIFEST_SHA256},os,e.SEASON1_MANIFEST_SHA256,title(e.SEASON1_MANIFEST_SHA256));
 }
 return protection;
}
export function validateSealedSocial(raw,m){
 const p=JSON.parse(raw);
 const country=i=>"COUNTRY_"+String(i).padStart(2,"0");
 const ids=["INSTALL","PREFIX_SCOPES",...Array.from({length:14},(_,i)=>country(i*5+1)+"_"+country(i*5+5))];
 need(raw===canonical(p)&&p.transactions?.length===16&&canonical(p.transactions.map(t=>t.id))===canonical(ids)&&
 p.transactions.every(t=>t.sql.startsWith("BEGIN ISOLATION LEVEL READ COMMITTED;")&&t.sql.endsWith("COMMIT;")&&Buffer.byteLength(t.sql)<1000000)&&
 typeof p.readback==="string"&&p.readback.startsWith("BEGIN ISOLATION LEVEL READ COMMITTED;")&&p.readback.endsWith("COMMIT;")&&Buffer.byteLength(p.readback)<100000,"PLAN_SHAPE");
 return sealSocialSourcePlan(p,m);
}
export async function sealReviewedSocial(root,docs,m,{requireGit=true}={}){
 const actual=await realpath(root);
 if(requireGit)need(actual===path.resolve(root)&&execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===m.worldCommit&&
 !execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"EXACT_CLEAN_WORLD_CHECKOUT");
 const rawPins=await readFile(path.join(root,"config/postwar-genesis/social-employment-creation-chunked-pins.v1.json"),"utf8");
 return validateSealedSocial(canonical(await renderSocialSourcePlan(actual,rawPins,await readFile(docs,"utf8"),m)),m);
}
async function management(sql){
 need(env.SUPABASE_ACCESS_TOKEN,"PRODUCTION_CREDENTIAL");
 const r=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:false})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error("NATIVE_SOCIAL_REQUEST_FAILED_RECONCILE_READ_ONLY");}
 await r.json();
}
async function run(mode){
 const m=readSocialManifest(env.SEASON1_NATIVE_C_MANIFEST,env.SEASON1_MANIFEST_SHA256);
 if(mode==="preflight"){
  const protection=await verifySocialContext(m);
  await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");console.log("NATIVE_SOCIAL_PREFLIGHT_OK");
 }else if(mode==="render"){
  need(!env.SUPABASE_ACCESS_TOKEN,"RENDER_NO_PRODUCTION_CREDENTIAL");
  await verifySocialContext(m,{execute:true});
  const p=await sealReviewedSocial(path.join(env.GITHUB_WORKSPACE,"world-native-social"),path.join(env.RUNNER_TEMP,"native-social-licence-countries.json"),m);
  await writeFile(path.join(env.RUNNER_TEMP,"native-social-plan.json"),canonical(p),{mode:0o600,flag:"wx"});console.log("NATIVE_SOCIAL_EXACT_RENDER_OK");
 }else if(mode==="execute"){
  await verifySocialContext(m,{execute:true});const p=validateSealedSocial(await readFile(path.join(env.RUNNER_TEMP,"native-social-plan.json"),"utf8"),m);
  for(const part of p.transactions){need(Date.parse(m.expiresAt)>Date.now(),"EXPIRED_RECONCILE_READ_ONLY");try{await management(part.sql);}catch{throw Error("NATIVE_SOCIAL_PARTIAL_OR_UNKNOWN_RECONCILE_READ_ONLY");}console.log("NATIVE_SOCIAL_ACCEPTED "+part.id);}
  need(Date.parse(m.expiresAt)>Date.now(),"EXPIRED_RECONCILE_READ_ONLY");await management(p.readback);
  console.log("NATIVE_SOCIAL_EXACT_70_PREFIX_122_LICENCE_70_MATCH_READBACK_NO_START");
 }else throw Error("NATIVE_SOCIAL_EXPLICIT_MODE_REQUIRED");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv[2]).catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
