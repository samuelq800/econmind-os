import {consumeCollectedFirstEpochRollbackSql} from './preopen-first-epoch-collected-seal-review.mjs';
import {compileVirginEpochTransaction} from './preopen-first-epoch-native-issuer.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';import {pathToFileURL} from 'node:url';import path from 'node:path';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {renderFreshFoundationNativeCandidate,foundationPlanDigest} from './continuous-foundation-install-plan.mjs';
import {normalizeExactCompare,parseExactInstallReceipt,prepareFirstEpochCatalogReview,finishFirstEpochCatalogReview} from './preopen-first-epoch-native-collector-review.mjs';
const root=process.env.WORLD_EPOCH_REVIEW_ROOT;assert.ok(root,'exact World source checkout required');
const dir=path.resolve(root,'docs/reviews/preopen-recovery-20261224');
const {readFoundationSources,renderContinuousEpochFoundationReview}=await import(pathToFileURL(path.join(dir,'continuous-epoch-foundation-renderer.mjs')));
const {reviewFreshContinuousFoundationCatalog}=await import(pathToFileURL(path.join(dir,'continuous-fresh-core-catalog-review.mjs')));
const inputs=readFoundationSources(root),{clock:clockHead,...parts}=inputs.parts,catalog=reviewFreshContinuousFoundationCatalog({...inputs.base,clockHead,...parts});
const source={foundationReviewSql:renderContinuousEpochFoundationReview(inputs).sql,preflight:catalog.preflight,postflight:catalog.postflight,bLegacySql:readFileSync(path.join(root,'database/proposals/preopen-owner/registered-preopen.sql'),'utf8'),bOwnerSql:readFileSync(path.join(dir,'preopen-epoch-owner-review-candidate.sql'),'utf8')};
const hash=x=>createHash('sha256').update(x).digest('hex'),sha=x=>hash(JSON.stringify(x,Object.keys(x).sort())),g=x=>x.repeat(40),h=x=>x.repeat(64),now=Date.parse('2026-12-25T01:00:00Z'),at=n=>new Date(now+n).toISOString();
const bReceipt={writeOutcome:'HTTP_OK',exactInstalledH0:true,neverReplay:true,canIssue:false,canStart:false},cReceipt={writeOutcome:'HTTP_OK',exactInstalledH0:true,neverReplay:true,canInstall:false,canStart:false};
const B={runId:'10',manifestSha256:h('1'),osCommit:g('a'),worldCommit:g('b'),receiptSha256:sha(bReceipt)};
const m={purpose:'INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION',osCommit:g('c'),worldCommit:g('b'),worldReviewHead:'30f633014e1babf5ee42fa89c28713f29ab365ad',admissionRef:'ADMISSION_'+h('E'),capacitySha256:h('e'),protection:h('f'),expiresAt:at(-120000),priorEpochRunId:B.runId,priorEpochManifestSha256:B.manifestSha256};
const historical=now-180000;
const p=renderFreshFoundationNativeCandidate({...source,manifest:m,manifestSha256:hash(canonical(m))},historical),envelope={manifest:m,planSha256:foundationPlanDigest(p)},claim=hash(canonical(envelope));
const C={runId:'11',manifestSha256:claim,osCommit:m.osCommit,worldCommit:m.worldCommit,receiptSha256:sha(cReceipt)};
const binding={issuerRunId:'12',issuerOsCommit:g('e'),issuerWorldCommit:g('b'),B,C};
const compare=(a,b)=>({base_commit:{sha:a},merge_base_commit:{sha:a},behind_by:0,status:a===b?'identical':'ahead',ahead_by:a===b?0:1,total_commits:a===b?0:1,commits:a===b?[]:[{sha:b}]});
const edge=(a,b)=>normalizeExactCompare(a,b,compare(a,b),true);
const prior=(type,ref,receipt)=>{const start=type==='B'?at(-300000):at(-180000),end=type==='B'?at(-240000):at(-110000);const steps=(type==='B'?['Seal B schema only after native protected approval','Install exact empty B schema once; read only reconcile; never activate']:['Seal C foundation only after native protected approval','Install exact empty C foundation once; read only reconcile; never activate']).map(name=>({name,status:'completed',conclusion:'success'}));return{run:{id:Number(ref.runId),run_attempt:1,status:'completed',conclusion:'success',path:'.github/workflows/release-world-v2-schema.yml',head_branch:'main',event:'workflow_dispatch',head_sha:ref.osCommit,repository:{id:1308370230},head_repository:{id:1308370230},actor:{id:134145263},triggering_actor:{id:134145263},display_title:(type==='B'?'Season 1 native PREOPEN epoch installation ':'Season 1 native continuous foundation installation ')+ref.manifestSha256,created_at:start,updated_at:end},job:{run_id:Number(ref.runId),run_attempt:1,head_sha:ref.osCommit,id:Number(ref.runId)+100,status:'completed',conclusion:'success',completed_at:end,name:type==='B'?'season1-native-epoch-install-protected':'season1-native-continuous-foundation-protected',steps},approvals:[{environments:[{id:29683682828,name:'supabase-production'}],state:'approved',user:{id:258837680}}],receipt};};
const evidence={B:prior('B',B,bReceipt),C:prior('C',C,cReceipt),ancestry:{BToIssuerOs:edge(B.osCommit,binding.issuerOsCommit),CToIssuerOs:edge(C.osCommit,binding.issuerOsCommit),BToIssuerWorld:edge(B.worldCommit,binding.issuerWorldCommit),CToIssuerWorld:edge(C.worldCommit,binding.issuerWorldCommit)}};
const args={binding,cEnvelope:envelope,cClaimed:claim,cSources:source,cRunCreatedAt:at(-180000)};
const row={observed_at:at(-1000),read_only:true,target:true,baseline:true,exact_b:true,fresh_core_postflight:{read_only:true,h0:true,tables_count:17,function_bodies_count:27,function_acl_owner_and_definer_count:27,tables_rls_and_raw_acl:true,all_empty:true}};
import {collectFirstEpochReadOnly,isCollectedFirstEpochReadOnlyReview} from './preopen-first-epoch-readonly-native-evidence.mjs';
const os='/repos/samuelq800/econmind-os',world='/repos/samuelq800/econmind-os-world-simulation';
const finishArgs={binding,cEnvelope:envelope,cClaimed:claim,cSources:source};
function fixture(fail=null){
 const seen=[];const get=async route=>{seen.push(['GET',route]);for(const key of ['B','C']){const p=evidence[key],prefix=os+'/actions/runs/'+binding[key].runId;
 if(route===prefix)return {body:p.run,hasNext:false};
 if(route===prefix+'/approvals')return {body:fail==='wrongapproval'?[{...p.approvals[0],user:{id:1}}]:p.approvals,hasNext:false};
 if(route===prefix+'/jobs?per_page=100')return {body:{jobs:[p.job],total_count:fail==='partialjob'?2:1},hasNext:false};
 }
 const m=route.match(/^(.*)\/compare\/([a-f0-9]{40})\.\.\.([a-f0-9]{40})\?per_page=100$/);assert(m&&[os,world].includes(m[1]));return {body:compare(m[2],m[3]),hasNext:fail==='partialcompare'};
 };
 const getJobLog=async route=>{seen.push(['LOG',route]);const p=Object.values({B:evidence.B,C:evidence.C}).find(v=>route===os+'/actions/jobs/'+v.job.id+'/logs');assert(p);const line=JSON.stringify(p.receipt);return fail==='duplicatelog'?line+'\n'+line:line;};
 const readCatalog=async req=>{seen.push(['READ_ONLY',req.querySha256]);assert.equal(req.readOnly,true);assert.match(req.query,/^select q\./);assert(!req.query.includes(';'));return {querySha256:req.querySha256,readOnly:true,rows:[fail==='catalogfalse'?{...row,exact_b:false}:row]};};
 return {seen,transport:{get,getJobLog,readCatalog}};
}
import {generateKeyPairSync} from 'node:crypto';
import {reviewEpochIntent} from './epoch-issuer-intent-review.mjs';
import {fixed} from './preopen-ticket-native-review.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {createHandoffChallenge,sealWriterHandoff,hostKeySha256} from './preopen-ticket-encrypted-handoff-review.mjs';
import {sealCollectedFirstEpochReview} from './preopen-first-epoch-collected-seal-review.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519'),candidateSql=source.bOwnerSql;
function issuer(candidateSqlOverride=candidateSql){
 const intent={purpose:'ISSUE_ONE_PREOPEN_EPOCH_NO_START',worldId:fixed.worldId,registrationRef:'TEST_REG_1',holderId:'TEST_HOLDER_1',osCommit:binding.issuerOsCommit,worldCommit:binding.issuerWorldCommit,imageSha256:h('a'),nodeConfigSha256:h('a'),instanceSha256:h('a'),capacityBindingSha256:h('a'),hostAttestationSha256:h('a'),priorLoginRunId:'1234',priorLoginManifestSha256:h('a'),expiresAt:at(300000),authorityEpoch:'1',authorityUntil:at(3600000),priorRegistrationRef:null,priorAuthoritySha256:null,priorNativeRunId:null,priorFence:null,expectedCandidateSqlSha256:hash(candidateSqlOverride),priorUnregisteredAttemptRef:null,priorUnregisteredAttemptSha256:null,priorUnregisteredAttemptRunId:null};
 const hostAttestation={schema:'seoul-preopen-host-attestation-v2',hostPublicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')};for(const k of ['worldId','registrationRef','holderId','osCommit','worldCommit','imageSha256','nodeConfigSha256','instanceSha256','authorityEpoch','expectedCandidateSqlSha256'])hostAttestation[k]=intent[k];
 intent.hostAttestationSha256=sha(hostAttestation);const envelope={intent,hostAttestation},claimed=reviewEpochIntent(intent,now).intentSha256;
 const env={name:'supabase-production',id:29683682828,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:1,type:'required_reviewers',prevent_self_review:true,reviewers:[{type:'User',reviewer:{id:258837680,login:'samuelq800'}}]},{id:2,type:'branch_policy'}]};
 const branchPolicies={total_count:1,branch_policies:[{id:3,name:'main',type:'branch'}]},wf='.github/workflows/release-world-v2-schema.yml',repo='samuelq800/econmind-os',base={run_attempt:1,repository:{id:1308370230},head_repository:{id:1308370230},head_sha:intent.osCommit,head_branch:'main',event:'workflow_dispatch',path:wf,actor:{id:134145263},triggering_actor:{id:134145263}};
 const approval=[{environments:[{id:29683682828,name:'supabase-production'}],state:'approved',user:{id:258837680}}];
 const context={repository:repo,ref:'refs/heads/main',event:'workflow_dispatch',attempt:'1',sha:intent.osCommit,actorId:'134145263',workflowRef:repo+'/'+wf+'@refs/heads/main',job:'season1-native-epoch-protected',runId:binding.issuerRunId,osCheckout:intent.osCommit,worldCheckout:intent.worldCommit,preflightProtection:validateProtection(env,branchPolicies,{environmentId:29683682828})};
 const currentEvidence={osMain:intent.osCommit,worldMain:intent.worldCommit,run:{...base,id:Number(context.runId),status:'in_progress',display_title:'Season 1 native PREOPEN epoch issuance '+claimed},priorLogin:{...base,id:1234,status:'completed',conclusion:'success',display_title:'Season 1 native PREOPEN machine login enrollment '+intent.priorLoginManifestSha256},approvals:approval,priorLoginApprovals:approval,environment:env,branchPolicies};
 const ch=createHandoffChallenge({runId:context.runId,intentSha256:claimed,hostKeySha256:hostKeySha256(hostAttestation.hostPublicKey),expiresAt:at(120000)},now);
 const journal=Buffer.from(JSON.stringify({event:'PREOPEN_SESSION_AWAITING_REGISTRATION',worldId:intent.worldId,holder:intent.holderId,registrationRef:intent.registrationRef,writerSession:{login:fixed.login,effective_login:fixed.login,auth:'scram-sha-256:'+fixed.login,login_oid:'1234',session_pid:4567,server_start:at(-600000),backend_start:at(-20000),read_only:'off'},clockStarted:false}));
 const handoff={...ch,raw:sealWriterHandoff(ch.challenge,journal,at(-1000),privateKey,now)},snapshot={authorityEpoch:'1',prior:null,expiredAttempt:null,observedAt:at(-1000)};
 return {envelope,claimed,context,currentEvidence,handoff,snapshot,candidateSql:candidateSqlOverride,consumed:new Set()};
}
import {collectProtectedFirstEpochReadOnly,collectProtectedFirstEpochNativeContext,sealAuthenticatedFirstEpochContext,collectFirstEpochNativePreapprovalReadOnly} from './preopen-first-epoch-protected-readonly-http.mjs';
function httpFixture(runId,fail=null,preflight=false){
 const i=issuer(preflight?source.bOwnerSql:candidateSql),b={...binding,issuerRunId:runId},env={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'samuelq800/econmind-os',GITHUB_REPOSITORY_ID:'1308370230',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',GITHUB_ACTOR_ID:'134145263',GITHUB_SHA:i.envelope.intent.osCommit,GITHUB_WORKFLOW_SHA:i.envelope.intent.osCommit,GITHUB_WORKFLOW_REF:'samuelq800/econmind-os/.github/workflows/release-world-v2-schema.yml@refs/heads/main',GITHUB_JOB:'season1-native-epoch-protected',GITHUB_RUN_ID:runId,SEASON1_EPOCH_PREFLIGHT_PROTECTION:i.context.preflightProtection,GITHUB_TOKEN:'SYNTHETIC_GITHUB',SUPABASE_ACCESS_TOKEN:'SYNTHETIC_SUPABASE'};
 if(preflight){env.GITHUB_JOB='season1-native-epoch-preflight';delete env.SUPABASE_ACCESS_TOKEN;}
 const args={envelope:i.envelope,claimed:i.claimed,binding:b,cEnvelope:envelope,cClaimed:claim,cSources:source,env,checkouts:{osCheckout:i.envelope.intent.osCommit,worldCheckout:i.envelope.intent.worldCommit}};
 const f=fixture(),seen=[],json=x=>new Response(JSON.stringify(x),{status:200,headers:{'content-type':'application/json'}});
 const request=async (url,opts)=>{
  seen.push([url,opts.method]);
  if(url.startsWith('https://api.github.com')){
   assert.equal(opts.method,'GET');assert.equal(opts.headers.Authorization,'Bearer SYNTHETIC_GITHUB');
   const route=url.slice('https://api.github.com'.length),rr=os+'/actions/runs/'+runId;
   if(route===rr)return json({...i.currentEvidence.run,id:Number(runId)});
   if(route===os+'/actions/runs/1234')return json(i.currentEvidence.priorLogin);
   if(route===os+'/actions/runs/1234/approvals')return json(i.currentEvidence.priorLoginApprovals);
   if(route===os+'/actions/runs/1234/jobs?per_page=100')return json({total_count:1,jobs:[{name:'season1-native-preopen-login-protected',run_id:1234,run_attempt:1,head_sha:i.envelope.intent.osCommit,status:'completed',conclusion:'success',steps:['Seal non-secret PREOPEN machine login metadata without production credentials','Enroll five approved fixed machine identities once and read back'].map(name=>({name,status:'completed',conclusion:fail==='priorstep'?'skipped':'success'}))}]});
   if(route===rr+'/approvals')return json(fail==='approval'?[{...i.currentEvidence.approvals[0],user:{id:1}}]:i.currentEvidence.approvals);
   if(route===os+'/branches/main')return json({commit:{sha:i.envelope.intent.osCommit}});
   if(route===world+'/branches/main')return json({commit:{sha:i.envelope.intent.worldCommit}});
   if(route===os+'/environments/supabase-production')return json(i.currentEvidence.environment);
   if(route===os+'/environments/supabase-production/deployment-branch-policies?per_page=100')return json(i.currentEvidence.branchPolicies);
   if(route.endsWith('/logs')){
    assert.equal(opts.redirect,'manual');const jid=route.split('/').at(-2),loc=(fail==='redirect'?'https://untrusted.example/':'https://test.blob.core.windows.net/')+jid+'?sig=synthetic';
    return new Response(null,{status:302,headers:{location:loc}});
   }
   const v=await f.transport.get(route);return json(v.body);
  }
  if(url.startsWith('https://test.blob.core.windows.net/')){
   assert.equal(opts.method,'GET');assert.equal(opts.headers,undefined);assert.equal(opts.redirect,'error');const jid=new URL(url).pathname.slice(1);
   if(fail==='oversizelog')return new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(2_000_000));c.enqueue(new Uint8Array(2_000_001));c.close();}}),{status:200});
   return new Response(await f.transport.getJobLog(os+'/actions/jobs/'+jid+'/logs'),{status:200});
  }
  assert(url.startsWith('https://api.supabase.com/v1/projects/')&&url.endsWith('/database/query'));assert.equal(opts.method,'POST');assert.equal(opts.headers.Authorization,'Bearer SYNTHETIC_SUPABASE');const q=JSON.parse(opts.body);assert.equal(q.read_only,true);assert.match(q.query,/^select q\./);assert(!q.query.includes(';'));return json([fail==='catalog'?{...row,exact_b:false}:row]);
 };
 return {args,request,seen,i};
}
import {boundedReadback,verifyVirginReadbackPreflight} from './preopen-first-epoch-native-issuer.mjs';
test('Management query 201 must still verify the one pinned catalog row, without retries',async()=>{
 for(const [runId,status,fail,reason] of [
  ['8101',201,null,null],['8102',201,'catalog',/FIRST_EPOCH_COLLECTOR_ACTUAL_CATALOG/],
  ['8103',202,null,/FIRST_EPOCH_HTTP_CATALOG_RESPONSE/],['8104',403,null,/FIRST_EPOCH_HTTP_CATALOG_RESPONSE/],
 ]){
  const f=httpFixture(runId,fail);
  const request=async(url,opts)=>{
   const response=await f.request(url,opts);
   return opts.method==='POST'?new Response(response.body,{status}):response;
  };
  const read=collectProtectedFirstEpochReadOnly(f.args,request,()=>now);
  if(reason)await assert.rejects(read,reason);
  else{const evidence=await read;assert.equal(evidence.canIssue,false);assert.equal(evidence.canStart,false);}
  assert.equal(f.seen.filter(x=>x[1]==='POST').length,1);
 }
});
test('permit preflight requires exact false on 200 or 201 and rejects incomplete or malformed replies',async()=>{
 const read=(status,rows)=>boundedReadback(Response.json(rows,{status}));
 for(const status of [200,201]){
  assert.equal(verifyVirginReadbackPreflight(await read(status,[{exact_permit:false}])),true);
  const after=await read(status,[{exact_permit:true}]);
  assert.deepEqual(after,{outcome:'HTTP_OK',rows:[{exact_permit:true}]});
  assert.throws(()=>verifyVirginReadbackPreflight(after),/ACTUAL_READBACK_PREFLIGHT/);
 }
 for(const status of [202,206,403,429,500])
  assert.deepEqual(await read(status,[{exact_permit:false}]),{outcome:'HTTP_REJECTED',rows:[]});
 for(const rows of [[],[{}],[{exact_permit:'false'}],[{exact_permit:false,extra:true}],[{exact_permit:false},{exact_permit:false}]]){
  const before=await read(201,rows);
  assert.throws(()=>verifyVirginReadbackPreflight(before),/ACTUAL_READBACK_PREFLIGHT/);
 }
 await assert.rejects(boundedReadback(new Response('not JSON',{status:201})),SyntaxError);
 await assert.rejects(boundedReadback(new Response('x'.repeat(10001),{status:201})),/READBACK_LIMIT/);
});

test('protected current native scope authenticates only fixed GET and one pinned READ ONLY catalog; no bearer on log storage',async()=>{
 const f=httpFixture('12'),x=await collectProtectedFirstEpochReadOnly(f.args,f.request,()=>now);assert.equal(x.canIssue,false);assert.equal(f.seen.filter(v=>v[1]==='POST').length,1);assert.equal(f.seen.filter(v=>v[0].startsWith('https://test.blob')).length,2);
 await assert.rejects(collectProtectedFirstEpochReadOnly(f.args,f.request,()=>now),/ONE_READ_ATTEMPT/);
 const bad=httpFixture('13');await assert.rejects(collectProtectedFirstEpochReadOnly({...bad.args,env:{...bad.args.env,GITHUB_ACTOR_ID:'1'}},bad.request,()=>now),/EXACT_CONTEXT/);assert.equal(bad.seen.length,0);
 for(const [id,fail] of [['14','approval'],['15','redirect'],['16','catalog'],['17','oversizelog']]){const f=httpFixture(id,fail);await assert.rejects(collectProtectedFirstEpochReadOnly(f.args,f.request,()=>now));assert.equal(f.seen.filter(v=>v[1]==='POST').length,fail==='catalog'?1:0);}
});

test('actual prior-login protected steps and current native context bind the composed signed seal, no forged context',async()=>{
 const f=httpFixture('18'),n=await collectProtectedFirstEpochNativeContext(f.args,f.request,()=>now);assert.equal(n.context.runId,'18');assert.equal(n.currentEvidence.priorLogin.id,1234);assert(Object.isFrozen(n.currentEvidence.priorLoginApprovals[0].user));assert.equal(n.canIssue,false);
 const i=f.i,intent=i.envelope.intent,ch=createHandoffChallenge({runId:'18',intentSha256:i.claimed,hostKeySha256:hostKeySha256(i.envelope.hostAttestation.hostPublicKey),expiresAt:at(120000)},now);
 const journal=Buffer.from(JSON.stringify({event:'PREOPEN_SESSION_AWAITING_REGISTRATION',worldId:intent.worldId,holder:intent.holderId,registrationRef:intent.registrationRef,writerSession:{login:fixed.login,effective_login:fixed.login,auth:'scram-sha-256:'+fixed.login,login_oid:'1234',session_pid:4567,server_start:at(-600000),backend_start:at(-20000),read_only:'off'},clockStarted:false}));
 const handoff={...ch,raw:sealWriterHandoff(ch.challenge,journal,at(-1000),privateKey,now)},a={nativeContext:n,envelope:i.envelope,claimed:i.claimed,handoff,candidateSql:i.candidateSql,consumed:new Set()};
 assert.throws(()=>sealAuthenticatedFirstEpochContext({...a,nativeContext:{...n}},now),/AUTHENTICATED_CONTEXT_PROVENANCE/);
 const o=sealAuthenticatedFirstEpochContext(a,now);
 assert.equal(hash(i.candidateSql),'fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a');
 const sql=consumeCollectedFirstEpochRollbackSql(o);
 const compiled=compileVirginEpochTransaction(o.plan,sql,'18');
 assert.equal(compiled.readOnlyTransaction,'BEGIN READ ONLY; '+o.plan.readback.sql+'; ROLLBACK;');
 assert.throws(()=>consumeCollectedFirstEpochRollbackSql(o));
 assert.equal(o.binding.runId,'18');assert.equal(o.canIssue,false);assert.throws(()=>sealAuthenticatedFirstEpochContext(a,now),/AUTHENTICATED_CONTEXT_PROVENANCE/);
 const bad=httpFixture('19','priorstep');await assert.rejects(collectProtectedFirstEpochNativeContext(bad.args,bad.request,()=>now),/PRIOR_LOGIN_STEPS/);assert.equal(bad.seen.filter(v=>v[1]==='POST').length,0);
 const drift=httpFixture('20');await assert.rejects(collectProtectedFirstEpochNativeContext({...drift.args,checkouts:{...drift.args.checkouts,worldCheckout:g('f')}},drift.request,()=>now),/ACTUAL_CHECKOUT_BOUNDARY/);assert.equal(drift.seen.length,0);
});

test('native preapproval HTTP reads only GitHub history and no DB or production secret; no reusable authority',async()=>{
 const f=httpFixture('22',null,true),r=await collectFirstEpochNativePreapprovalReadOnly(f.args,f.request,()=>now);
 assert.equal(r.canIssue,false);assert.equal(r.canStart,false);assert.equal(r.history.freshCatalogVerified,false);assert.equal(r.requiresFreshProtectedCatalog,true);
 assert.equal(f.seen.filter(x=>x[1]==='POST').length,0);assert.equal(f.seen.filter(x=>x[0].startsWith('https://test.blob')).length,2);
 await assert.rejects(collectFirstEpochNativePreapprovalReadOnly(f.args,f.request,()=>now),/PREFLIGHT_ONE_ATTEMPT/);
 const x=httpFixture('23',null,true);await assert.rejects(collectFirstEpochNativePreapprovalReadOnly({...x.args,env:{...x.args.env,SUPABASE_ACCESS_TOKEN:'SYNTHETIC'}},x.request,()=>now),/PREFLIGHT_NO_SECRET_CONTEXT/);assert.equal(x.seen.length,0);
 for(const [id,cause] of [['24','priorstep'],['25','redirect'],['26','oversizelog']]){
  const x=httpFixture(id,cause,true);await assert.rejects(collectFirstEpochNativePreapprovalReadOnly(x.args,x.request,()=>now));assert.equal(x.seen.filter(v=>v[1]==='POST').length,0);
 }
});

import {nativeEpochFailureCode} from './preopen-first-epoch-native-controller.mjs';
import {collectMeasuredProtectedFirstEpochNativeContext} from './preopen-first-epoch-protected-readonly-http.mjs';
test('fixed failure stages expose no response, route, token or SQL and never retry catalog',async t=>{
 const lines=[];
 t.mock.method(console,'log',(...args)=>lines.push(args));
 const stages=['CURRENT_GITHUB','PRIOR_LOGIN','INSTALL_HISTORY','CATALOG_REQUEST','CATALOG_VALIDATE'];
 const secret='Bearer FAKE_TOKEN\nselect FAKE_SQL';
 const bad=httpFixture('710');
 await assert.rejects(collectMeasuredProtectedFirstEpochNativeContext(bad.args,bad.request,()=>now),/CHECKOUT_ABSOLUTE_ROOT/);
 assert.deepEqual(lines.splice(0),[['FIRST_EPOCH_CHECKOUT_BEGIN']]);
 assert.equal(bad.seen.length,0);
 for(const [idx,[fail,last,code]] of [
  ['network',0,'NATIVE_EPOCH_CONTROLLER_FAILED_CLOSED'],
  ['priorstep',1,'FIRST_EPOCH_HTTP_PRIOR_LOGIN_STEPS'],
  ['redirect',2,'FIRST_EPOCH_HTTP_LOG_REDIRECT'],
  ['denied',3,'FIRST_EPOCH_HTTP_CATALOG_RESPONSE'],
  ['broken',3,'FIRST_EPOCH_HTTP_BODY_JSON'],
  ['catalog',4,'FIRST_EPOCH_COLLECTOR_ACTUAL_CATALOG'],
  ['future',4,'EPOCH_INSTALL_CHAIN_FRESH_CATALOG'],
  ['stale',4,'EPOCH_INSTALL_CHAIN_FRESH_CATALOG']
 ].entries()){
  const f=httpFixture(String(711+idx),fail);
  let posts=0;
  const request=async(url,opts)=>{
   if(fail==='network')throw Error(secret);
   if(opts.method==='POST'){
    posts++;
    assert.equal(JSON.parse(opts.body).read_only,true);
    if(fail==='future'||fail==='stale')return Response.json([{...row,observed_at:at(fail==='future'?1:-90001)}]);
    if(['denied','broken'].includes(fail))return new Response(secret,{status:fail==='denied'?403:200});
   }
   return f.request(url,opts);
  };
  await assert.rejects(collectProtectedFirstEpochNativeContext(f.args,request,()=>now),e=>nativeEpochFailureCode(e)===code);
  assert.equal(posts,last>=3?1:0);
  assert.deepEqual(lines.splice(0),stages.slice(0,last+1).map(s=>['FIRST_EPOCH_'+s+'_BEGIN']));
  assert.equal(nativeEpochFailureCode(Error(code+secret)),'NATIVE_EPOCH_CONTROLLER_FAILED_CLOSED');
 }
});

// Regression: the 2026-12-28 World history has 101 immutable commits.
import {jsonGet} from './preopen-first-epoch-protected-readonly-http.mjs';
const pageFrom=g('a'),pageTo=g('d'),pageRoute=world+'/compare/'+pageFrom+'...'+pageTo+'?per_page=100';
const pagedCommits=Array.from({length:101},(_,i)=>({sha:i===100?pageTo:(i+1).toString(16).padStart(40,'0')}));
function pageFixture(fault){
 const seen=[];
 const request=async(url,opts)=>{
  seen.push(url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer SYNTHETIC_GITHUB');
  const second=url.endsWith('&page=2');assert.equal(url,'https://api.github.com'+pageRoute+(second?'&page=2':''));
  const result={...compare(pageFrom,pageTo),ahead_by:101,total_commits:101,commits:second?pagedCommits.slice(100):pagedCommits.slice(0,100)};
  let next=!second;
  if(fault==='missing-next'&&!second)next=false;
  if(fault==='extra-next'&&second)next=true;
  if(fault==='short-page'&&second)result.commits=[];
  if(fault==='duplicate'&&second)result.commits=[pagedCommits[0]];
  if(fault==='wrong-head'&&second)result.commits=[{sha:g('f')}];
  if(fault==='drift'&&second)result.base_commit={sha:g('e')};
  if(fault==='total-drift'&&second)result.total_commits=102;
  if(fault==='cap')result.total_commits=1001;
  if(fault==='http'&&second)return new Response('{}',{status:403});
  return new Response(JSON.stringify(result),{status:200,headers:next?{link:'<https://untrusted.invalid/ignored>; rel="next"'}:{}});
 };
 return {request,seen};
}
test('immutable 101-commit compare reads page 2 from fixed API and verifies exact complete ancestry',async()=>{
 const f=pageFixture(),r=await jsonGet(pageRoute,'SYNTHETIC_GITHUB',f.request);
 assert.equal(r.hasNext,false);assert.equal(r.body.commits.length,101);assert.equal(r.body.commits.at(-1).sha,pageTo);
 assert.equal(normalizeExactCompare(pageFrom,pageTo,r.body,true).complete,true);
 assert.deepEqual(f.seen,['https://api.github.com'+pageRoute,'https://api.github.com'+pageRoute+'&page=2']);
});
for(const fault of ['missing-next','extra-next','short-page','duplicate','wrong-head','drift','total-drift','cap','http']){
 test('immutable compare fails closed on '+fault,async()=>{
  const f=pageFixture(fault);await assert.rejects(()=>jsonGet(pageRoute,'SYNTHETIC_GITHUB',f.request),/FIRST_EPOCH_/);assert.ok(f.seen.length<=2);
 });
}
test('non-compare GET still rejects pagination and cannot request arbitrary page',async()=>{
 const request=async()=>new Response('{}',{status:200,headers:{link:'<https://api.github.com/page/2>; rel="next"'}});
 await assert.rejects(()=>jsonGet(os+'/branches/main','SYNTHETIC_GITHUB',request),/GET_RESPONSE/);
 await assert.rejects(()=>jsonGet(pageRoute+'&page=2','SYNTHETIC_GITHUB',request),/GET_ROUTE/);
});
