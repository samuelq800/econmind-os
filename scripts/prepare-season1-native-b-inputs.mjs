/** Generates exact non-secret workflow inputs. Read-only GitHub calls only; no
 * dispatch, database call, credential handling, branch mutation or approval.
 * Run from the reviewed OS checkout; provide exact merged World clean checkout.
 */
import {createHash} from "node:crypto";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {verifySeason1NativeApproval} from "./world-v2-season1-490-install-review.mjs";
import {action,publishAction,bindSourceGuard,validateAdmissionManifest} from "./season1-native-admission-release.mjs";
import {install,publish,bindFinanceInstall,validatePlan,validateFinanceManifest} from "./season1-native-finance-release.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const os="/repos/"+FIXED.repo,world="/repos/samuelq800/econmind-os-world-simulation";
const wf=".github/workflows/release-world-v2-schema.yml";
const nativeA={id:"51081383307",digest:"4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f"};
const exact260="3179a849335dcfdfb87f32ac6f7a249433b719ae";
const need=(v,code)=>{if(!v)throw Error("PREPARE_NATIVE_B_"+code);};
const commit=/^[0-9a-f]{40}$/u, hex=/^[0-9a-f]{64}$/u, id=/^[1-9][0-9]{0,15}$/u;
const countries=Array.from({length:70},(_,i)=>"COUNTRY_"+String(i+1).padStart(2,"0"));
function gh(route){for(let n=0;n<4;n++){try{return JSON.parse(execFileSync("gh",["api",route],{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,maxBuffer:16*1024*1024}));}catch(e){if(n===3||!String(e.stderr??"").includes("403"))throw Error("PREPARE_NATIVE_B_GITHUB_READ_FAILED");}}}
async function prior(get,runId,digest,title){
 need(id.test(runId??"")&&hex.test(digest??""),"PRIOR_RECEIPT_SHAPE");
 const route=os+"/actions/runs/"+runId;
 const [r,a]=await Promise.all([get(route),get(route+"/approvals")]);
 need(String(r.id)===runId&&r.status==="completed"&&r.conclusion==="success"&&r.run_attempt===1&&r.head_branch==="main"&&r.event==="workflow_dispatch"&&r.path===wf&&r.actor?.id===FIXED.dispatcherId&&r.triggering_actor?.id===FIXED.dispatcherId,"PRIOR_EXACT_NATIVE_RUN");
 verifySeason1NativeApproval({authorizedManifestSha256:digest},{run:r,approvals:a},digest,title+" "+digest);
}
export async function observe(purpose,get=gh){
 const [user,main,p260,p263,environment,policies]=await Promise.all([get("/user"),get(os+"/branches/main"),get(world+"/pulls/260"),get(world+"/pulls/263"),get(os+"/environments/supabase-production"),get(os+"/environments/supabase-production/deployment-branch-policies?per_page=100")]);
 need(user.id===FIXED.dispatcherId,"EXACT_EXISTING_DISPATCHER");
 need(main.name==="main"&&commit.test(main.commit.sha??""),"OS_MAIN");
 need(p260.merged===true&&p260.base?.ref==="main"&&p260.head?.sha===exact260&&commit.test(p260.merge_commit_sha??""),"WORLD_260_NOT_MERGED");
 need(p263.merged===true&&p263.merge_commit_sha==="c184e2b8aed394bb8271a0c594e8477feb3bffb3","WORLD_263_NOT_MERGED");
 const cmp=await get(world+"/compare/"+p263.merge_commit_sha+"..."+p260.merge_commit_sha);
 need(cmp.behind_by===0&&["ahead","identical"].includes(cmp.status),"WORLD_DEPENDENCY");
 if([install,publish].includes(purpose)){
  const p245=await get(os+"/pulls/245");
  need(p245.merged===true&&p245.base?.ref==="main"&&commit.test(p245.head?.sha??"")&&commit.test(p245.merge_commit_sha??""),"OS_245_FINANCE_FIX_NOT_MERGED");
  const q=await get(os+"/compare/"+p245.merge_commit_sha+"..."+main.commit.sha);
  need(q.behind_by===0&&["ahead","identical"].includes(q.status),"OS_245_NOT_MAIN_ANCESTOR");
 }
 await prior(get,nativeA.id,nativeA.digest,"Season 1 490 import");
 return {osCommit:main.commit.sha,worldCommit:p260.merge_commit_sha,worldPrHead:exact260,sourceNativeRunId:nativeA.id,sourceAuthorizationSha256:nativeA.digest,protection:validateProtection(environment,policies,{environmentId:FIXED.envId})};
}
function cleanRoot(root,sha){
 need(execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim()===sha&&!execFileSync("git",["-C",root,"status","--porcelain=v1","--untracked-files=all"],{encoding:"utf8"}).trim(),"CHECKOUT_NOT_EXACT_AND_CLEAN");
}
export async function renderInputs(purpose,root,base,previous={},archive,now=Date.now()){
 need([action,publishAction,install,publish].includes(purpose),"PURPOSE");
 const dir=path.join(root,"database/proposals/season1-native-dual-admission"), role=await import(pathToFileURL(path.join(dir,"protected-role-plan.mjs")).href);
 const expiresAt=new Date(now+45*60*1000).toISOString();
 let m,inputName,sqlHash;
 if([action,publishAction].includes(purpose)){
  m={schemaVersion:"season1-native-admission-release-v1",purpose,...base,renderedSqlSha256:"0".repeat(64),expiresAt};
  if(purpose===publishAction)Object.assign(m,{installNativeRunId:previous.installNativeRunId,installManifestSha256:previous.installManifestSha256});
  const sql=bindSourceGuard(purpose===action?role.admissionInstall(await readFile(path.join(dir,"install.sql"),"utf8")):role.admissionPublish(),m);
  m.renderedSqlSha256=sha(sql);validateAdmissionManifest(m,now);
  inputName="season1_native_admission_manifest";sqlHash=m.renderedSqlSha256;
 }else{
  const plan=await import(pathToFileURL(path.join(dir,"capacity-plan.mjs")).href);
  m={schemaVersion:"season1-native-finance-release-v1",purpose,...base,admissionNativeRunId:previous.admissionNativeRunId,admissionManifestSha256:previous.admissionManifestSha256,admissionRef:previous.admissionRef,planSha256:"0".repeat(64),expiresAt};
  let transactions,readback;
  if(purpose===install){
   const sql=role.financeInstall(await readFile(path.join(dir,"../finance-budget-capacity-source.sql"),"utf8"),await readFile(path.join(dir,"capacity-review.sql"),"utf8"),await readFile(path.join(dir,"capacity-capsule.sql"),"utf8"));
   transactions=[{id:"INSTALL",sql:bindFinanceInstall(sql,m)}];
   readback="select to_regclass('world_v2.finance_budget_capacity_original') is not null as installed,(select count(*) from world_v2.finance_budget_capacity_original)=0 as empty,to_regprocedure('world_v2.publish_season1_finance_capacity_capsule(text,text,text)') is not null as publisher,(select count(*) from world_v2.world_writer_lease)=0 as no_lease";
  }else{
   Object.assign(m,{financeInstallNativeRunId:previous.financeInstallNativeRunId,financeInstallManifestSha256:previous.financeInstallManifestSha256});
   need(archive&&sha(await readFile(archive))==="2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72","OFFICIAL_ARCHIVE");
   const temp=await mkdtemp(path.join(tmpdir(),"econmind-native-b-"));
   try{
    const output=path.join(temp,"capsules.json");
    execFileSync("python3",[path.join(dir,"build-capacity-capsules.py"),archive,output],{stdio:"pipe"});
    const capsules=JSON.parse(await readFile(output,"utf8"));
    need(canonical(Object.keys(capsules).sort())===canonical(countries),"COUNTRY_ROSTER");
    transactions=countries.map(id=>({id,sql:role.financeCountry(id,m.admissionRef,capsules[id])}));
    readback=plan.capacityReadback(m.admissionRef);
   }finally{await rm(temp,{recursive:true,force:true});}
  }
  m.planSha256=sha(canonical(validatePlan({purpose,transactions:transactions.map(x=>({...x,sha256:sha(x.sql)})),readback},m)));
  validateFinanceManifest(m,now);inputName="season1_native_finance_manifest";sqlHash=m.planSha256;
 }
 return {workflow:wf,ref:"main",inputs:{confirmation:purpose,season1_manifest_sha256:sha(canonical(m)),[inputName]:canonical(m)},sqlHash,expiresAt};
}
async function run(){
 const [purpose,root,previousFile,archive]=process.argv.slice(2);
 need(purpose&&root,"ARGS_PURPOSE_WORLD_CHECKOUT_PREVIOUS_RECEIPTS_FILE_OPTIONAL_ARCHIVE");
 const base=await observe(purpose),previous=previousFile?JSON.parse(await readFile(previousFile,"utf8")):{};
 cleanRoot(root,base.worldCommit);
 cleanRoot(path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),base.osCommit);
 if(purpose===publishAction)await prior(gh,previous.installNativeRunId,previous.installManifestSha256,"Season 1 native admission installation");
 if([install,publish].includes(purpose)){
  await prior(gh,previous.admissionNativeRunId,previous.admissionManifestSha256,"Season 1 native admission publication");
  need(/^ADMISSION_[A-F0-9]{64}$/u.test(previous.admissionRef??""),"ACTUAL_ADMISSION_READBACK_REF_REQUIRED");
  if(purpose===publish)await prior(gh,previous.financeInstallNativeRunId,previous.financeInstallManifestSha256,"Season 1 native Finance capacity installation");
 }
 console.log(JSON.stringify(await renderInputs(purpose,path.resolve(root),base,previous,archive),null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run().catch(e=>{console.error(String(e.message??e));process.exitCode=1;});
