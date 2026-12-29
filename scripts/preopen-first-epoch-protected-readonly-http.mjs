/** Protected first-epoch READ ONLY HTTP adapter. No dispatcher, writer or SQL
 * execution route is provided. Call only from separately reviewed native job.
 * Test request injection never constitutes a real provider authorization. */
import {createHash} from 'node:crypto';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {validateEpochEnvelope} from './preopen-epoch-native-issuer-review.mjs';
import {measureFirstEpochNativeCheckouts,isMeasuredFirstEpochNativeCheckout,readMeasuredFirstEpochOwnerCandidate} from './preopen-first-epoch-native-checkout-review.mjs';
import {normalizeExactCompare} from './preopen-first-epoch-native-collector-review.mjs';
import {sealCollectedFirstEpochReview,consumeCollectedFirstEpochRollbackSql} from './preopen-first-epoch-collected-seal-review.mjs';
import {reviewFirstEpochNativePreflight} from './preopen-first-epoch-native-preflight-review.mjs';
import {collectFirstEpochReadOnly,collectFirstEpochPriorEvidence,isCollectedFirstEpochPriorEvidence} from './preopen-first-epoch-readonly-native-evidence.mjs';
const R='samuelq800/econmind-os',OS='/repos/'+R,WORLD='/repos/samuelq800/econmind-os-world-simulation',WF='.github/workflows/release-world-v2-schema.yml',RUN=/^[1-9][0-9]{0,15}$/,H=/^[a-f0-9]{64}$/;
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=(x,c)=>{if(!x)throw Error('FIRST_EPOCH_HTTP_'+c)};
const exact=(x,ks)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===ks.slice().sort().join(',');
const active=new Set(),preflightActive=new Set(),contextBrand=new WeakSet(),sealUsed=new WeakSet(),measuredContextBrand=new WeakMap(),measuredSignedSeals=new WeakSet();
function immutable(x){if(x&&typeof x==='object'){Object.values(x).forEach(immutable);Object.freeze(x)}return x;}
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
// Immutable SHA-to-SHA comparisons may exceed one GitHub page. Follow only
// locally constructed, bounded page numbers on the existing allowlisted route,
// never a response-supplied URL. All other GETs still require a complete page.
export async function jsonGet(route,token,request){
 need(routeAllowed(route),'GET_ROUTE');
 const match=route.match(/\/compare\/([a-f0-9]{40})\.\.\.([a-f0-9]{40})\?per_page=100$/);
 const getPage=async suffix=>{
  const r=await request('https://api.github.com'+route+suffix,{method:'GET',redirect:'error',headers:headers(token),signal:AbortSignal.timeout(10000)});
  need(r.status===200,'GET_RESPONSE');
  return {body:await boundedJson(r,8_000_000),next:r.headers.get('link')?.includes('rel="next"')===true};
 };
 const first=await getPage('');
 if(!match){need(!first.next,'GET_RESPONSE');return {body:first.body,hasNext:false}}
 const [,from,to]=match,body=first.body,total=body?.total_commits;
 need(Number.isSafeInteger(total)&&total>=0&&total<=1000,'COMPARE_PAGE_LIMIT');
 const pages=Math.max(1,Math.ceil(total/100)),commits=[];
 const append=(result,page)=>{
  const x=result.body;
  need(x?.base_commit?.sha===from&&x?.merge_base_commit?.sha===from&&x.status===(from===to?'identical':'ahead')&&x.behind_by===0&&x.ahead_by===total&&x.total_commits===total,'COMPARE_PAGE_METADATA');
  need(Array.isArray(x.commits)&&x.commits.length===Math.min(100,Math.max(0,total-(page-1)*100))&&result.next===(page<pages),'COMPARE_PAGE_INCOMPLETE');
  commits.push(...x.commits);
 };
 append(first,1);
 for(let page=2;page<=pages;page++)append(await getPage('&page='+page),page);
 const assembled={...body,commits};
 // Require exact ancestor, no divergence, full unique commit count and exact
 // terminating head, using the original complete-response verification.
 normalizeExactCompare(from,to,assembled,true);
 return {body:assembled,hasNext:false};
}
export async function getJobLog(route,token,request){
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
async function collectProtectedContext({envelope,claimed,binding,cEnvelope,cClaimed,cSources,env=process.env,checkouts},request,clock,withContext){
 const v=validateEpochEnvelope(envelope,claimed,clock()),i=envelope.intent;
 need(i.authorityEpoch==='1'&&i.priorUnregisteredAttemptRef===null&&env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY===R&&env.GITHUB_REPOSITORY_ID==='1308370230'&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_ACTOR_ID==='134145263'&&env.GITHUB_SHA===i.osCommit&&env.GITHUB_WORKFLOW_REF===R+'/'+WF+'@refs/heads/main'&&env.GITHUB_JOB==='season1-native-epoch-protected'&&typeof env.GITHUB_RUN_ID==='string'&&RUN.test(env.GITHUB_RUN_ID)&&env.GITHUB_RUN_ID===binding?.issuerRunId&&binding.issuerOsCommit===i.osCommit&&binding.issuerWorldCommit===i.worldCommit&&H.test(env.SEASON1_EPOCH_PREFLIGHT_PROTECTION??'')&&typeof env.GITHUB_TOKEN==='string'&&env.GITHUB_TOKEN.length>0&&typeof env.SUPABASE_ACCESS_TOKEN==='string'&&env.SUPABASE_ACCESS_TOKEN.length>0,'EXACT_CONTEXT');
 if(withContext)need(exact(checkouts,['osCheckout','worldCheckout'])&&checkouts.osCheckout===i.osCommit&&checkouts.worldCheckout===i.worldCommit&&env.GITHUB_WORKFLOW_SHA===i.osCommit,'ACTUAL_CHECKOUT_BOUNDARY');
 const key=env.GITHUB_RUN_ID+':'+claimed;need(!active.has(key),'ONE_READ_ATTEMPT');active.add(key);
 const get=route=>jsonGet(route,env.GITHUB_TOKEN,request),runRoute=OS+'/actions/runs/'+env.GITHUB_RUN_ID;
 console.log('FIRST_EPOCH_CURRENT_GITHUB_BEGIN');
 const [run,approval,main,world,protection,policies]=await Promise.all([runRoute,runRoute+'/approvals',OS+'/branches/main',WORLD+'/branches/main',OS+'/environments/supabase-production',OS+'/environments/supabase-production/deployment-branch-policies?per_page=100'].map(get));
 need(String(run.body.id)===env.GITHUB_RUN_ID&&main.body.commit?.sha===i.osCommit&&world.body.commit?.sha===i.worldCommit,'CURRENT_HEAD');
 const guard=validateProtection(protection.body,policies.body,{environmentId:29683682828});
 need(guard===env.SEASON1_EPOCH_PREFLIGHT_PROTECTION,'PROTECTION_DRIFT');
 verifySeason1NativeRun({osCommit:i.osCommit,dispatcherId:134145263,workflowPath:WF},{run:run.body,mainCommit:main.body.commit.sha});
 verifySeason1NativeApproval({authorizedManifestSha256:v.intentSha256},{run:run.body,approvals:approval.body},v.intentSha256,'Season 1 native PREOPEN epoch issuance '+v.intentSha256);
 let currentEvidence=null,ctx=null;
 if(withContext){
  need(typeof i.priorLoginRunId==='string'&&RUN.test(i.priorLoginRunId)&&![env.GITHUB_RUN_ID,binding.B.runId,binding.C.runId].includes(i.priorLoginRunId),'PRIOR_LOGIN_ID');
  console.log('FIRST_EPOCH_PRIOR_LOGIN_BEGIN');
  const route=OS+'/actions/runs/'+i.priorLoginRunId;
  const [prior,approved,jobs]=await Promise.all([get(route),get(route+'/approvals'),get(route+'/jobs?per_page=100')]);
  const p=prior.body,l=jobs.body;
  need(String(p?.id)===i.priorLoginRunId&&p.status==='completed'&&p.conclusion==='success'&&p.run_attempt===1&&p.repository?.id===1308370230&&p.head_repository?.id===1308370230&&p.path===WF&&p.head_branch==='main'&&p.event==='workflow_dispatch'&&p.actor?.id===134145263&&p.triggering_actor?.id===134145263&&/^[a-f0-9]{40}$/.test(p.head_sha??''),'PRIOR_LOGIN_RUN');
  verifySeason1NativeApproval({authorizedManifestSha256:i.priorLoginManifestSha256},{run:p,approvals:approved.body},i.priorLoginManifestSha256,'Season 1 native PREOPEN machine login enrollment '+i.priorLoginManifestSha256);
  need(Array.isArray(l.jobs)&&l.total_count===l.jobs.length,'PRIOR_LOGIN_JOBS');
  const matches=l.jobs.filter(x=>x.name==='season1-native-preopen-login-protected');need(matches.length===1,'PRIOR_LOGIN_PROTECTED');
  const job=matches[0],steps=['Seal non-secret PREOPEN machine login metadata without production credentials','Enroll five approved fixed machine identities once and read back'];
  need(String(job.run_id)===i.priorLoginRunId&&job.run_attempt===1&&job.head_sha===p.head_sha&&job.status==='completed'&&job.conclusion==='success'&&Array.isArray(job.steps)&&steps.every(n=>{const x=job.steps.filter(v=>v.name===n);return x.length===1&&x[0].status==='completed'&&x[0].conclusion==='success'}),'PRIOR_LOGIN_STEPS');
  const ancestry=await get(OS+'/compare/'+p.head_sha+'...'+i.osCommit+'?per_page=100');normalizeExactCompare(p.head_sha,i.osCommit,ancestry.body,!ancestry.hasNext);
  currentEvidence=immutable(structuredClone({run:run.body,approvals:approval.body,osMain:main.body.commit.sha,worldMain:world.body.commit.sha,environment:protection.body,branchPolicies:policies.body,priorLogin:p,priorLoginApprovals:approved.body}));
  ctx=Object.freeze({repository:R,ref:env.GITHUB_REF,event:env.GITHUB_EVENT_NAME,attempt:env.GITHUB_RUN_ATTEMPT,sha:env.GITHUB_SHA,actorId:env.GITHUB_ACTOR_ID,workflowRef:env.GITHUB_WORKFLOW_REF,job:env.GITHUB_JOB,runId:env.GITHUB_RUN_ID,osCheckout:checkouts.osCheckout,worldCheckout:checkouts.worldCheckout,preflightProtection:guard});
 }
 let read=false;
 const readCatalog=async q=>{
  need(!read&&exact(q,['query','querySha256','readOnly'])&&q.readOnly===true&&typeof q.query==='string'&&sha(q.query)===q.querySha256&&q.query.startsWith('select q.*, to_char(clock_timestamp()')&&!q.query.includes(';'),'ONE_PINNED_READ_ONLY');read=true;
  console.log('FIRST_EPOCH_CATALOG_REQUEST_BEGIN');
  const r=await request('https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query',{method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),headers:{Authorization:'Bearer '+env.SUPABASE_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query:q.query,read_only:true})});
  // Supabase documents 201 for POST /database/query. Keep 200 compatibility.
  need(r.status===200||r.status===201,'CATALOG_RESPONSE');
  const rows=await boundedJson(r,1_000_000);
  console.log('FIRST_EPOCH_CATALOG_VALIDATE_BEGIN');
  return {querySha256:q.querySha256,readOnly:true,rows};
 };
 console.log('FIRST_EPOCH_INSTALL_HISTORY_BEGIN');
 const collection=await collectFirstEpochReadOnly({binding,cEnvelope,cClaimed,cSources},{get,getJobLog:route=>getJobLog(route,env.GITHUB_TOKEN,request),readCatalog},clock);
 if(!withContext)return collection;
 const out=Object.freeze({classification:'AUTHENTICATED_FIRST_EPOCH_READONLY_CONTEXT_REVIEW_ONLY',collection,context:ctx,currentEvidence,canIssue:false,canStart:false});contextBrand.add(out);return out;
}
export const collectProtectedFirstEpochReadOnly=(args,request=fetch,clock=Date.now)=>collectProtectedContext(args,request,clock,false);
export const collectProtectedFirstEpochNativeContext=(args,request=fetch,clock=Date.now)=>collectProtectedContext(args,request,clock,true);
export function sealAuthenticatedFirstEpochContext({nativeContext,envelope,claimed,handoff,snapshot,candidateSql,consumed},now=Date.now()){
 need(contextBrand.has(nativeContext)&&!sealUsed.has(nativeContext)&&nativeContext.canIssue===false,'AUTHENTICATED_CONTEXT_PROVENANCE');sealUsed.add(nativeContext);
 return sealCollectedFirstEpochReview({collection:nativeContext.collection,envelope,claimed,context:nativeContext.context,currentEvidence:nativeContext.currentEvidence,handoff,snapshot,candidateSql,consumed},now);
}

// Actual native caller must use the measured route, never supply its own head assertions.
export async function collectMeasuredProtectedFirstEpochNativeContext(args,request=fetch,clock=Date.now){
 console.log('FIRST_EPOCH_CHECKOUT_BEGIN');
 const checkouts=measureFirstEpochNativeCheckouts(args.env??process.env,args.envelope?.intent);
 need(isMeasuredFirstEpochNativeCheckout(checkouts),'MEASURED_CHECKOUT_PROVENANCE');
 console.log('FIRST_EPOCH_OWNER_SOURCE_BEGIN');
 const candidate=readMeasuredFirstEpochOwnerCandidate(checkouts,args.envelope?.intent);
 const context=await collectProtectedFirstEpochNativeContext({...args,checkouts},request,clock);
 measuredContextBrand.set(context,Object.freeze({checkouts,candidate}));return context;
}
export function sealMeasuredAuthenticatedFirstEpochContext(args,now=Date.now()){
 need(measuredContextBrand.has(args.nativeContext),'MEASURED_CONTEXT_PROVENANCE');
 const source=measuredContextBrand.get(args.nativeContext);measuredContextBrand.delete(args.nativeContext);
 console.log('FIRST_EPOCH_OWNER_RECHECK_BEGIN');
 const candidate=readMeasuredFirstEpochOwnerCandidate(source.checkouts,args.envelope?.intent);
 need(candidate===source.candidate&&(args.candidateSql===undefined||args.candidateSql===candidate),'MEASURED_OWNER_CANDIDATE');
 console.log('FIRST_EPOCH_SIGNED_HANDOFF_BEGIN');
 const seal=sealAuthenticatedFirstEpochContext({...args,candidateSql:candidate},now);
 measuredSignedSeals.add(seal);return seal;
}

// Candidate for the future native preflight, deliberately before production
// environment approval: authenticated fixed GETs and signed log storage only.
export async function collectFirstEpochNativePreapprovalReadOnly({envelope,claimed,binding,cEnvelope,cClaimed,env=process.env},request=fetch,clock=Date.now){
 const input=immutable(structuredClone({envelope,binding,cEnvelope,cClaimed})),context=Object.freeze({...env}),i=input.envelope?.intent;
 const v=validateEpochEnvelope(input.envelope,claimed,clock());
 need(context.GITHUB_ACTIONS==='true'&&context.GITHUB_REPOSITORY===R&&context.GITHUB_REPOSITORY_ID==='1308370230'&&context.GITHUB_REF==='refs/heads/main'&&context.GITHUB_EVENT_NAME==='workflow_dispatch'&&context.GITHUB_RUN_ATTEMPT==='1'&&context.GITHUB_ACTOR_ID==='134145263'&&context.GITHUB_JOB==='season1-native-epoch-preflight'&&context.GITHUB_SHA===i.osCommit&&context.GITHUB_WORKFLOW_SHA===i.osCommit&&context.GITHUB_WORKFLOW_REF===R+'/'+WF+'@refs/heads/main'&&RUN.test(context.GITHUB_RUN_ID??'')&&context.GITHUB_RUN_ID===input.binding?.issuerRunId&&i.authorityEpoch==='1'&&i.priorUnregisteredAttemptRef===null&&!context.SUPABASE_ACCESS_TOKEN&&typeof context.GITHUB_TOKEN==='string'&&context.GITHUB_TOKEN.length>0,'PREFLIGHT_NO_SECRET_CONTEXT');
 const key=context.GITHUB_RUN_ID+':'+v.intentSha256;need(!preflightActive.has(key),'PREFLIGHT_ONE_ATTEMPT');preflightActive.add(key);
 const get=route=>jsonGet(route,context.GITHUB_TOKEN,request),runRoute=OS+'/actions/runs/'+context.GITHUB_RUN_ID,loginRoute=OS+'/actions/runs/'+i.priorLoginRunId;
 const [run,main,world,environment,branchPolicies,priorLogin,priorLoginApprovals,priorLoginJobs]=await Promise.all([runRoute,OS+'/branches/main',WORLD+'/branches/main',OS+'/environments/supabase-production',OS+'/environments/supabase-production/deployment-branch-policies?per_page=100',loginRoute,loginRoute+'/approvals',loginRoute+'/jobs?per_page=100'].map(get));
 need(String(run.body.id)===context.GITHUB_RUN_ID&&main.body.commit?.sha===i.osCommit&&world.body.commit?.sha===i.worldCommit&&/^[a-f0-9]{40}$/.test(priorLogin.body?.head_sha??''),'PREFLIGHT_CURRENT_HEAD');
 const priorLoginCompare=await get(OS+'/compare/'+priorLogin.body.head_sha+'...'+i.osCommit+'?per_page=100');
 const prior=await collectFirstEpochPriorEvidence(input.binding,{get,getJobLog:route=>getJobLog(route,context.GITHUB_TOKEN,request)},clock);
 need(isCollectedFirstEpochPriorEvidence(prior)&&prior.freshCatalogVerified===false,'PREFLIGHT_PRIOR_PROVENANCE');
 return reviewFirstEpochNativePreflight({...input,claimed,context,evidence:{run:run.body,osMain:main.body.commit.sha,worldMain:world.body.commit.sha,environment:environment.body,branchPolicies:branchPolicies.body,priorLogin:priorLogin.body,priorLoginApprovals:priorLoginApprovals.body,priorLoginJobs:priorLoginJobs.body,priorLoginCompare:priorLoginCompare.body,priorLoginCompareComplete:!priorLoginCompare.hasNext,priorEvidence:prior.evidence}},clock());
}

// A measured native seal, not a hand-built review object, may yield the exact
// original rollback-only SQL once. The read-only adapter never executes SQL.
export function consumeMeasuredFirstEpochRollbackSql(seal){
 need(measuredSignedSeals.has(seal),'MEASURED_SIGNED_SEAL_PROVENANCE');
 measuredSignedSeals.delete(seal);return consumeCollectedFirstEpochRollbackSql(seal);
}
