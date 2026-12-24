/** Protected first-epoch READ ONLY HTTP adapter. No dispatcher, writer or SQL
 * execution route is provided. Call only from separately reviewed native job.
 * Test request injection never constitutes a real provider authorization. */
import {createHash} from 'node:crypto';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {validateEpochEnvelope} from './preopen-epoch-native-issuer-review.mjs';
import {collectFirstEpochReadOnly} from './preopen-first-epoch-readonly-native-evidence.mjs';
const R='samuelq800/econmind-os',OS='/repos/'+R,WORLD='/repos/samuelq800/econmind-os-world-simulation',WF='.github/workflows/release-world-v2-schema.yml',RUN=/^[1-9][0-9]{0,15}$/,H=/^[a-f0-9]{64}$/;
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=(x,c)=>{if(!x)throw Error('FIRST_EPOCH_HTTP_'+c)};
const exact=(x,ks)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===ks.slice().sort().join(',');
const active=new Set();
const headers=token=>({Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+token});
const routeAllowed=route=>typeof route==='string'&&(
 new RegExp('^'+OS+'/actions/runs/[1-9][0-9]{0,15}(?:/approvals|/jobs\\?per_page=100)?$').test(route)||
 [OS+'/branches/main',WORLD+'/branches/main',OS+'/environments/supabase-production',OS+'/environments/supabase-production/deployment-branch-policies?per_page=100'].includes(route)||
 [OS,WORLD].some(p=>new RegExp('^'+p+'/compare/[a-f0-9]{40}\\.\\.\\.[a-f0-9]{40}\\?per_page=100$').test(route)));
async function boundedUtf8(r,max){
 const length=r.headers.get('content-length');
 need(length===null||(/^[0-9]+$/.test(length)&&Number(length)<=max),'BODY_LENGTH');
 const reader=r.body?.getReader();need(reader,'NO_RESPONSE_STREAM');
 const chunks=[];let count=0;try{
  for(;;){const {done,value}=await reader.read();if(done)break;need(value instanceof Uint8Array,'BODY_CHUNK');count+=value.byteLength;if(count>max){await reader.cancel().catch(()=>{});throw Error('FIRST_EPOCH_HTTP_BODY_LIMIT')}chunks.push(value);}
 }finally{reader.releaseLock();}
 try{return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,count));}catch{throw Error('FIRST_EPOCH_HTTP_BODY_ENCODING')}
}
async function boundedJson(r,max){const s=await boundedUtf8(r,max);try{return JSON.parse(s)}catch{throw Error('FIRST_EPOCH_HTTP_BODY_JSON')}}
async function jsonGet(route,token,request){
 need(routeAllowed(route),'GET_ROUTE');
 const r=await request('https://api.github.com'+route,{method:'GET',redirect:'error',headers:headers(token),signal:AbortSignal.timeout(10000)});
 need(r.status===200&&!r.headers.get('link')?.includes('rel="next"'),'GET_RESPONSE');
 return {body:await boundedJson(r,8_000_000),hasNext:false};
}
async function getJobLog(route,token,request){
 need(typeof route==='string'&&new RegExp('^'+OS+'/actions/jobs/[1-9][0-9]{0,15}/logs$').test(route),'LOG_ROUTE');
 let r=await request('https://api.github.com'+route,{method:'GET',redirect:'manual',headers:headers(token),signal:AbortSignal.timeout(10000)});
 if(r.status===302){
  const loc=r.headers.get('location');let url;try{url=new URL(loc)}catch{throw Error('FIRST_EPOCH_HTTP_LOG_REDIRECT')}
  // Only GH-issued signed HTTPS log storage. Never forward GitHub credentials
  // to the signed storage host; unexpected host or subsequent redirect fails.
  need(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&url.search.length>1&&(/^[a-z0-9-]+\.blob\.core\.windows\.net$/.test(url.hostname)||/^[a-z0-9.-]+\.actions\.githubusercontent\.com$/.test(url.hostname)),'LOG_REDIRECT');
  r=await request(url.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000)});
 }
 need(r.status===200,'LOG_RESPONSE');return boundedUtf8(r,4_000_000);
}
export async function collectProtectedFirstEpochReadOnly({envelope,claimed,binding,cEnvelope,cClaimed,cSources,env=process.env},request=fetch,clock=Date.now){
 const v=validateEpochEnvelope(envelope,claimed,clock()),i=envelope.intent;
 need(i.authorityEpoch==='1'&&i.priorUnregisteredAttemptRef===null&&env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY===R&&env.GITHUB_REPOSITORY_ID==='1308370230'&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_ACTOR_ID==='134145263'&&env.GITHUB_SHA===i.osCommit&&env.GITHUB_WORKFLOW_REF===R+'/'+WF+'@refs/heads/main'&&env.GITHUB_JOB==='season1-native-epoch-protected'&&typeof env.GITHUB_RUN_ID==='string'&&RUN.test(env.GITHUB_RUN_ID)&&env.GITHUB_RUN_ID===binding?.issuerRunId&&binding.issuerOsCommit===i.osCommit&&binding.issuerWorldCommit===i.worldCommit&&H.test(env.SEASON1_EPOCH_PREFLIGHT_PROTECTION??'')&&typeof env.GITHUB_TOKEN==='string'&&env.GITHUB_TOKEN.length>0&&typeof env.SUPABASE_ACCESS_TOKEN==='string'&&env.SUPABASE_ACCESS_TOKEN.length>0,'EXACT_CONTEXT');
 const key=env.GITHUB_RUN_ID+':'+claimed;need(!active.has(key),'ONE_READ_ATTEMPT');active.add(key);
 const get=route=>jsonGet(route,env.GITHUB_TOKEN,request),runRoute=OS+'/actions/runs/'+env.GITHUB_RUN_ID;
 const [run,approval,main,world,protection,policies]=await Promise.all([runRoute,runRoute+'/approvals',OS+'/branches/main',WORLD+'/branches/main',OS+'/environments/supabase-production',OS+'/environments/supabase-production/deployment-branch-policies?per_page=100'].map(get));
 need(String(run.body.id)===env.GITHUB_RUN_ID&&main.body.commit?.sha===i.osCommit&&world.body.commit?.sha===i.worldCommit,'CURRENT_HEAD');
 const guard=validateProtection(protection.body,policies.body,{environmentId:29683682828});
 need(guard===env.SEASON1_EPOCH_PREFLIGHT_PROTECTION,'PROTECTION_DRIFT');
 verifySeason1NativeRun({osCommit:i.osCommit,dispatcherId:134145263,workflowPath:WF},{run:run.body,mainCommit:main.body.commit.sha});
 verifySeason1NativeApproval({authorizedManifestSha256:v.intentSha256},{run:run.body,approvals:approval.body},v.intentSha256,'Season 1 native PREOPEN epoch issuance '+v.intentSha256);
 let read=false;
 const readCatalog=async q=>{
  need(!read&&exact(q,['query','querySha256','readOnly'])&&q.readOnly===true&&typeof q.query==='string'&&sha(q.query)===q.querySha256&&q.query.startsWith('select q.*, to_char(clock_timestamp()')&&!q.query.includes(';'),'ONE_PINNED_READ_ONLY');read=true;
  const r=await request('https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query',{method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),headers:{Authorization:'Bearer '+env.SUPABASE_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query:q.query,read_only:true})});
  need(r.status===200,'CATALOG_RESPONSE');
  return {querySha256:q.querySha256,readOnly:true,rows:await boundedJson(r,1_000_000)};
 };
 return collectFirstEpochReadOnly({binding,cEnvelope,cClaimed,cSources},{get,getJobLog:route=>getJobLog(route,env.GITHUB_TOKEN,request),readCatalog},clock);
}
