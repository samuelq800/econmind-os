/** Original protected schema-only native release. No source publication,
 * licensing, reader EXEC, login, lease, clock, commands or start. */
import {readFile,writeFile,appendFile,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {safeManagementDiagnostic} from './season1-dual-admin-recovery.mjs';
import {readIndustryManifest,verifyIndustryContextReview} from './season1-native-industry-context-review.mjs';
import {renderExactIndustryBoundPlan,industrySchemaReadback} from './season1-native-industry-bound-plan.mjs';
const env=process.env,sha=x=>createHash('sha256').update(x).digest('hex');
const need=(ok,c)=>{if(!ok)throw Error('NATIVE_INDUSTRY_SCHEMA_RELEASE_'+c);};
export async function sealIndustryNativePlan(root,m,{requireGit=true}={}){
 const actual=await realpath(root);
 if(requireGit)need(actual===path.resolve(root)&&execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===m.worldCommit&&!execFileSync('git',['-C',root,'status','--porcelain=v1','--untracked-files=all'],{encoding:'utf8'}).trim(),'EXACT_CLEAN_WORLD_CHECKOUT');
 const sql=await renderExactIndustryBoundPlan(actual,m);
 need(sha(sql)===m.planSqlSha256&&Buffer.byteLength(sql)<100000,'EXACT_PLAN_SQL_SHA');return sql;
}
async function management(sql,readOnly=false){
 need(env.SUPABASE_ACCESS_TOKEN,'PRODUCTION_CREDENTIAL');
 const r=await fetch('https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query',{method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),headers:{Authorization:'Bearer '+env.SUPABASE_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query:sql,read_only:readOnly})});
 if(!r.ok){console.error(JSON.stringify({httpStatus:r.status,...safeManagementDiagnostic(await r.text())}));throw Error('NATIVE_INDUSTRY_REQUEST_FAILED_RECONCILE_READ_ONLY');}
 return r.json();
}
const input=()=>readIndustryManifest(env.SEASON1_NATIVE_INDUSTRY_MANIFEST,env.SEASON1_MANIFEST_SHA256);
const fields=['catalog','empty_compact','no_direct','no_reader','nologin','h0','no_lease','no_commands','no_events','no_seats'];
export function validateIndustryNativeReadback(rows){need(Array.isArray(rows)&&rows.length===1&&fields.every(k=>rows[0]?.[k]===true),'POSTREADBACK');return true;}
async function run(mode){
 // Context verification is mandatory in every step. Render has no
 // production credential; its protected environment is already approved.
 const m=input(),options={env,execute:mode!=='preflight'};
 if(mode==='preflight'){
  need(!env.SUPABASE_ACCESS_TOKEN,'PREFLIGHT_NO_PRODUCTION_CREDENTIAL');
  const {protection}=await verifyIndustryContextReview(m,options);
  await appendFile(env.GITHUB_OUTPUT,'environment=supabase-production\nprotection='+protection+'\n');
  console.log('NATIVE_INDUSTRY_PREFLIGHT_OK');
 }else if(mode==='render'){
  need(!env.SUPABASE_ACCESS_TOKEN,'RENDER_NO_PRODUCTION_CREDENTIAL');
  await verifyIndustryContextReview(m,options);
  const sql=await sealIndustryNativePlan(path.join(env.GITHUB_WORKSPACE,'world-native-industry'),m);
  await writeFile(path.join(env.RUNNER_TEMP,'native-industry-plan.sql'),sql,{mode:0o600,flag:'wx'});
  console.log('NATIVE_INDUSTRY_EXACT_SCHEMA_RENDER_OK');
 }else if(mode==='execute'){
  await verifyIndustryContextReview(m,options);
  const sql=await readFile(path.join(env.RUNNER_TEMP,'native-industry-plan.sql'),'utf8');
  need(sha(sql)===m.planSqlSha256&&Buffer.byteLength(sql)<100000&&Date.parse(m.expiresAt)>Date.now(),'EXACT_APPROVED_SQL');
  // A single approved transaction. Do not retry an ambiguous response.
  await management(sql);
  validateIndustryNativeReadback(await management(industrySchemaReadback(),true));
  console.log('NATIVE_INDUSTRY_SCHEMA_INSTALLED_NO_SOURCE_NO_READER_NO_START');
 }else throw Error('NATIVE_INDUSTRY_RELEASE_MODE');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv[2]).catch(e=>{console.error(String(e?.message??e));process.exitCode=1;});
