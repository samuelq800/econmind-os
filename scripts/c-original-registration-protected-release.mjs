/** Approved dispatcher for fixed, separately reviewed C original transaction.
 * No role changes outside the one exact, independently approved database request.
 * No automatic retry. A failed/ambiguous reply requires independent reconciliation.
 */
import assert from "node:assert/strict";
import {readFile,writeFile,appendFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {FIXED} from "./season1-dual-admin-atomic-import.mjs";
import {safeManagementDiagnostic} from "./season1-dual-admin-recovery.mjs";
import {verifyCOriginalProtectedContext,parseCOriginalManifest} from "./c-original-registration-protected-context.mjs";
import {bindCRegistrarSourcePair} from "./c-registrar-source-pair-review.mjs";
import {renderProtectedCOriginal} from "./c-original-registration-protected-plan.mjs";
const H=s=>createHash("sha256").update(s).digest("hex");
const env=process.env;
const mode=process.argv[2];
const names={industryBytes:"registrar.json",rentBytes:"rent-bundle.json",industryPlanBytes:"industry-route.json",rentPlanBytes:"rent-route.json",readbackBytes:"readback.sql"};
const confirmation=scope=>"REGISTER_WORLD_SEASON1_NATIVE_C_"+scope.toUpperCase()+"_ORIGINAL_NO_START";
async function render(dir,scope){
 const entries=await Promise.all(Object.entries(names).map(async ([k,v])=>[k,await readFile(path.join(dir,v))]));
 return renderProtectedCOriginal(scope,Object.fromEntries(entries));
}
const sqlFile=()=>path.join(env.RUNNER_TEMP,"c-original-bound.sql");
const installerPredicate="current_user='postgres' AND session_user='postgres' AND current_setting('role')='none' AS installer";
const observerPredicate="current_user='supabase_read_only_user' AND session_user='supabase_read_only_user' AND current_setting('role')='none' AS observer";
const gateKeys=["read_only","observer","target","h0","post_b_history_empty","runtime_empty"];
// Supabase Management API read_only:true uses a separate, fixed read-only login.
// The pinned write transaction still requires postgres via its independent locked guard.
export function readonlyCOriginalPreflight(gate){
 assert.equal(typeof gate,"string");
 assert.equal(gate.split(installerPredicate).length,2,"EXACT_READONLY_IDENTITY_PREDICATE_REQUIRED");
 assert.equal(gate.split("$1").length,2,"EXACT_READONLY_WORLD_BINDING_REQUIRED");
 return gate.replace(installerPredicate,observerPredicate).replace("$1","'"+FIXED.worldId+"'");
}
export function verifyReadonlyCOriginalGate(read){
 const single=Array.isArray(read)&&read.length===1&&read[0]!==null&&typeof read[0]==="object"&&!Array.isArray(read[0]);
 const checks=Object.fromEntries(gateKeys.map(k=>[k,single&&read[0][k]===true]));
 // Report only known boolean flags and shape, never arbitrary response data.
 assert.ok(single&&Object.values(checks).every(Boolean),"FRESH_PRODUCTION_READONLY_GATE_FAILED "+JSON.stringify({single,checks}));
 return Object.freeze(checks);
}
async function management(sql,readOnly){
 assert.ok(env.SUPABASE_ACCESS_TOKEN,"PROTECTED_PRODUCTION_CREDENTIAL_REQUIRED");
 const r=await fetch("https://api.supabase.com/v1/projects/"+FIXED.projectRef+"/database/query",{method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),headers:{Authorization:"Bearer "+env.SUPABASE_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({query:sql,read_only:readOnly})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error("C_ORIGINAL_REQUEST_FAILED_RECONCILE_READ_ONLY");}
 return r.json();
}
async function main(){
 const raw=env.SEASON1_NATIVE_C_MANIFEST,digest=env.SEASON1_MANIFEST_SHA256;
 const m=parseCOriginalManifest(raw,digest);
 assert.equal(env.SEASON1_C_ORIGINAL_CONFIRMATION,confirmation(m.scope));
 const protectedStage=mode==="render"||mode==="execute";
 const ctx=await verifyCOriginalProtectedContext(raw,digest,{protectedStage});
 assert.equal(ctx.scope,m.scope);
 if(mode==="preflight"||mode==="render"){
  assert.ok(!env.SUPABASE_ACCESS_TOKEN,"NO_PRODUCTION_CREDENTIAL_DURING_RENDER");
  const p=await render(path.join(env.RUNNER_TEMP,"c-source-pair"),m.scope);
  assert.equal(p.sha256,m.boundSqlSha256,"EXACT_APPROVED_TRANSACTION");
  if(mode==="preflight"){
   await appendFile(env.GITHUB_OUTPUT,"environment=supabase-production\nprotection="+ctx.protection+"\n");
  }else{
   assert.equal(ctx.canRegister,true);
   await writeFile(sqlFile(),p.sql,{flag:"wx",mode:0o600});
  }
  console.log("C_ORIGINAL_"+mode.toUpperCase()+"_EXACT_NO_START");
 }else if(mode==="execute"){
  assert.equal(ctx.canRegister,true);
  const sql=await readFile(sqlFile(),"utf8");
  assert.equal(H(sql),m.boundSqlSha256,"EXACT_APPROVED_TRANSACTION");
  assert.ok(Date.parse(m.expiresAt)>Date.now(),"EXPIRED");
  const d=path.join(env.RUNNER_TEMP,"c-source-pair");
  const [ip,rp]=await Promise.all([readFile(path.join(d,"industry-route.json")),readFile(path.join(d,"rent-route.json"))]);
  bindCRegistrarSourcePair(ip,rp);
  const gate=JSON.parse(ip).reviewSteps.find(x=>x.id==="read-only-preflight").query;
  const read=await management(readonlyCOriginalPreflight(gate),true);
  console.log(JSON.stringify({classification:"C_ORIGINAL_FIXED_READONLY_PREFLIGHT",checks:verifyReadonlyCOriginalGate(read)}));
  // Exactly one write. No implicit retries; SQL includes locked H0, empty/readback
  // assertions, fixed temporary roles and exact graph restoration before COMMIT.
  await management(sql,false);
  const roles=m.scope==="industry"?"world_v2_industry_source":"world_v2_beneficial_rent_source";
  const result=await management("select current_setting('transaction_read_only')='on' as read_only, not pg_has_role('postgres','"+roles+"_owner','SET') and not pg_has_role('postgres','"+roles+"_publisher','SET') as restored, exists(select from world_v2.world_head where world_id='"+FIXED.worldId+"' and world_version=0 and event_sequence=0) as h0, not exists(select from world_v2.world_writer_lease) and not exists(select from world_v2.preopen_epoch_ticket) and not exists(select from world_v2.command_submission) as no_start",true);
  assert.ok(Array.isArray(result)&&result.length===1&&result[0].read_only===true&&result[0].restored===true&&result[0].h0===true&&result[0].no_start===true,"INDEPENDENT_H0_ROLE_READBACK_FAILED");
  console.log("C_ORIGINAL_ATOMIC_REGISTRATION_RECEIPT_NO_START_"+m.scope.toUpperCase());
 }else throw Error("C_ORIGINAL_EXPLICIT_MODE_REQUIRED");
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
