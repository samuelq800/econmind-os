import {readFile,writeFile,appendFile,mkdir} from "node:fs/promises";
import {createHash,createPrivateKey} from "node:crypto";
import {execFileSync} from "node:child_process";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {FIXED} from "./season1-dual-admin-atomic-import.mjs";
import {githubReadOnly,validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {verifySeason1NativeRun,verifySeason1NativeApproval} from "./world-v2-season1-490-install-review.mjs";
import {reviewIssuerIntent,bindWriterObservation} from "./preopen-ticket-issuer-intent-review.mjs";
import {renderBoundTicket} from "./preopen-ticket-bound-sql.mjs";
import {createHandoffChallenge,openWriterHandoff,hostKeySha256} from "./preopen-ticket-encrypted-handoff-review.mjs";
const PURPOSE="ISSUE_ONE_PREOPEN_TICKET_NO_START";
const wf=".github/workflows/release-world-v2-schema.yml",prefix="/repos/"+FIXED.repo,world="/repos/samuelq800/econmind-os-world-simulation";
const E=process.env,hash=v=>createHash("sha256").update(v).digest("hex");
const requireOk=(ok,c)=>{if(!ok)throw Error("NATIVE_PREOPEN_TICKET_"+c)};
const H=/^[a-f0-9]{64}$/;
const safeId=x=>/^[1-9][0-9]{0,15}$/.test(x??"")&&Number.isSafeInteger(Number(x));
const title=x=>"Season 1 native PREOPEN ticket issuance "+x;
const exact=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k.sort().join(",");
export function validateEnvelope(raw,claimed,now=Date.now()){
 const x=JSON.parse(raw);
 requireOk(exact(x,["intent","hostAttestation"])&&x.intent.purpose===PURPOSE,"INPUT");
 const checked=reviewIssuerIntent(x.intent,now),a=x.hostAttestation;
 requireOk(exact(a,["schema","worldId","worldCommit","imageSha256","nodeConfigSha256","instanceSha256","registrationRef","holderId","hostPublicKey"])&&a.schema==="seoul-preopen-host-attestation-v1","HOST_ATTESTATION");
 for(const k of ["worldId","worldCommit","imageSha256","nodeConfigSha256","instanceSha256","registrationRef","holderId"])requireOk(a[k]===x.intent[k],"HOST_"+k);
 const canonical=JSON.stringify(Object.fromEntries(Object.keys(a).sort().map(k=>[k,a[k]])));
 requireOk(hash(canonical)===x.intent.hostAttestationSha256&&checked.intentSha256===claimed,"INTENT_DIGEST");
 const hostPin=hostKeySha256(a.hostPublicKey);
 return {intent:x.intent,attestation:a,digest:checked.intentSha256,hostPin};
}
async function gh(route,allow404=false){
 requireOk(route.startsWith(prefix+"/")||route===world+"/branches/main","ROUTE");
 for(let i=0;i<4;i++){
 const r=await fetch("https://api.github.com"+route,{headers:{Authorization:"Bearer "+E.GITHUB_TOKEN,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"},redirect:"error",signal:AbortSignal.timeout(10000)});
 if(allow404&&r.status===404)return null;
 if(r.ok){requireOk(!r.headers.get("link")?.includes('rel="next"'),"PAGINATION");return r.json()}
 if(r.status!==403||i===3||r.headers.get("x-ratelimit-remaining")==="0")throw Error("NATIVE_PREOPEN_TICKET_GITHUB_"+r.status);
 await new Promise(r=>setTimeout(r,250*(i+1)));
 }
}
async function verifyNative(x,protectedStep){
 const {intent,digest}=x,id=E.GITHUB_RUN_ID;
 requireOk(E.GITHUB_REPOSITORY===FIXED.repo&&E.GITHUB_REF==="refs/heads/main"&&E.GITHUB_EVENT_NAME==="workflow_dispatch"&&E.GITHUB_RUN_ATTEMPT==="1"&&E.GITHUB_SHA===intent.osCommit&&E.GITHUB_ACTOR_ID===String(FIXED.dispatcherId)&&E.GITHUB_WORKFLOW_REF===FIXED.repo+"/"+wf+"@refs/heads/main"&&E.GITHUB_JOB===(protectedStep?"season1-native-ticket-protected":"season1-native-ticket-preflight")&&safeId(id),"CONTEXT");
 requireOk(execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim()===intent.osCommit,"CHECKOUT");
 const get=githubReadOnly(E.GITHUB_TOKEN),route=prefix+"/actions/runs/"+id,prior=prefix+"/actions/runs/"+intent.priorLoginRunId;
 const [run,main,env,policies,w,old,oldApprovals]=await Promise.all([get(route),get(prefix+"/branches/main"),get(prefix+"/environments/supabase-production"),get(prefix+"/environments/supabase-production/deployment-branch-policies?per_page=100"),gh(world+"/branches/main"),get(prior),get(prior+"/approvals")]);
 const protection=validateProtection(env,policies,{environmentId:FIXED.envId});
 requireOk(String(run.id)===id&&run.display_title===title(digest)&&main.commit.sha===intent.osCommit&&w.commit.sha===intent.worldCommit,"CURRENT_HEAD");
 verifySeason1NativeRun({osCommit:intent.osCommit,dispatcherId:FIXED.dispatcherId,workflowPath:wf},{run,mainCommit:main.commit.sha,environment:env,branchPolicies:policies});
 requireOk(String(old.id)===intent.priorLoginRunId&&old.status==="completed"&&old.conclusion==="success"&&old.run_attempt===1&&old.path===wf&&old.head_branch==="main"&&old.event==="workflow_dispatch"&&old.actor?.id===FIXED.dispatcherId&&old.triggering_actor?.id===FIXED.dispatcherId,"PRIOR_LOGIN");
 verifySeason1NativeApproval({authorizedManifestSha256:intent.priorLoginManifestSha256},{run:old,approvals:oldApprovals},intent.priorLoginManifestSha256,"Season 1 native PREOPEN machine login enrollment "+intent.priorLoginManifestSha256);
 if(protectedStep){requireOk(E.PREOPEN_TICKET_PROTECTION===protection,"PROTECTION_DRIFT");verifySeason1NativeApproval({authorizedManifestSha256:digest},{run,approvals:await get(route+"/approvals")},digest,title(digest))}
 return protection;
}
const dir=()=>path.join(E.RUNNER_TEMP,"preopen-ticket-issuer");
async function main(mode){
 const x=validateEnvelope(E.PREOPEN_TICKET_ENVELOPE,E.SEASON1_MANIFEST_SHA256);
 if(mode==="preflight"){requireOk(!E.SUPABASE_ACCESS_TOKEN,"PREFLIGHT_CREDENTIAL");const protection=await verifyNative(x,false);await appendFile(E.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+protection+"\n");return}
 if(mode==="challenge"){requireOk(!E.SUPABASE_ACCESS_TOKEN,"CHALLENGE_CREDENTIAL");await verifyNative(x,true);await mkdir(dir(),{mode:0o700});
 const c=createHandoffChallenge({runId:E.GITHUB_RUN_ID,intentSha256:x.digest,hostKeySha256:x.hostPin,expiresAt:new Date(Math.min(Date.now()+175000,Date.parse(x.intent.expiresAt)-30000)).toISOString()});
 await writeFile(path.join(dir(),"challenge.json"),JSON.stringify(c.challenge),{mode:0o600,flag:"wx"});
 await writeFile(path.join(dir(),"recipient.pem"),c.recipientPrivateKey.export({type:"pkcs8",format:"pem"}),{mode:0o600,flag:"wx"});
 console.log("PREOPEN_HANDOFF_CHALLENGE_READY");return}
 requireOk(mode==="execute"&&E.SUPABASE_ACCESS_TOKEN,"EXECUTION_CONTEXT");await verifyNative(x,true);
 const c=JSON.parse(await readFile(path.join(dir(),"challenge.json"),"utf8")),key=createPrivateKey(await readFile(path.join(dir(),"recipient.pem")));
 const branch="preopen-handoff/"+x.digest+"/"+E.GITHUB_RUN_ID;let ref;
 while(Date.now()<Date.parse(c.expiresAt)-30000){ref=await gh(prefix+"/git/ref/heads/"+branch,true);if(ref)break;await new Promise(r=>setTimeout(r,2000))}
 requireOk(ref?.ref==="refs/heads/"+branch&&/^[a-f0-9]{40}$/.test(ref.object?.sha??""),"NO_HANDOFF");
 const file=await gh(prefix+"/contents/preopen-handoff.json?ref="+ref.object.sha);
 requireOk(file.type==="file"&&file.encoding==="base64"&&file.size<=20000,"HANDOFF_FILE");
 const observed=openWriterHandoff(Buffer.from(file.content,"base64"),c,key,x.attestation.hostPublicKey,new Set());
 await verifyNative(x,true);
 const bound=bindWriterObservation(x.intent,observed.journal,observed.observedAt);
 requireOk(execFileSync("git",["-C","world-native-ticket","rev-parse","HEAD"],{encoding:"utf8"}).trim()===x.intent.worldCommit,"WORLD_CHECKOUT");
 const original=await readFile("world-native-ticket/database/proposals/preopen-owner/registered-preopen.sql","utf8");
 const sql=renderBoundTicket(bound.manifest,original);
 const response=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(45000),headers:{Authorization:"Bearer "+E.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:false})});
 requireOk(response.ok,"UNKNOWN_RECONCILE_READ_ONLY_NEVER_REPLAY");
 const m=bound.manifest,w="'"+m.worldId+"'",registrationSql="'"+m.registrationRef+"'",holder="'"+m.holderId+"'";
 const readback="select (select count(*)=1 and bool_and(world_id="+w+" and registration_ref="+registrationSql+" and holder_id="+holder+" and session_pid="+m.sessionPid+" and login_oid="+m.loginOid+" and revision=0) from world_v2.preopen_ticket) as exact_ticket,(select count(*)=0 from world_v2.preopen_registration) as no_registration,(select count(*)=0 from world_v2.preopen_lease_fact) as no_lease,(select count(*)=0 from world_v2.world_writer_lease) as no_legacy_lease,(select count(*)=1 and bool_and(world_version=0 and event_sequence=0) from world_v2.world_head where world_id="+w+") as h0";
 const rs=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),headers:{Authorization:"Bearer "+E.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:readback,read_only:true})});
 requireOk(rs.ok,"READBACK_UNKNOWN_NEVER_REPLAY");
 const actual=await rs.json();requireOk(actual?.length===1&&["exact_ticket","no_registration","no_lease","no_legacy_lease","h0"].every(k=>actual[0]?.[k]===true),"READBACK_RECONCILE_NEVER_REPLAY");
 console.log("PREOPEN_SINGLE_TICKET_H0_NO_REGISTRATION_NO_LEASE_NO_START");
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main(process.argv[2]).catch(e=>{console.error(/^NATIVE_PREOPEN_TICKET_[A-Za-z0-9_]+$/.test(e.message)?e.message:"NATIVE_PREOPEN_TICKET_FAILED_CLOSED");process.exitCode=1});
