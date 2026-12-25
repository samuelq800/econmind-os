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
const m={purpose:'INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION',osCommit:g('c'),worldCommit:g('b'),worldReviewHead:g('d'),admissionRef:'ADMISSION_'+h('E'),capacitySha256:h('e'),protection:h('f'),expiresAt:at(-120000),priorEpochRunId:B.runId,priorEpochManifestSha256:B.manifestSha256};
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
import {collectFirstEpochReadOnly,isCollectedFirstEpochReadOnlyReview,collectFirstEpochPriorEvidence,isCollectedFirstEpochPriorEvidence} from './preopen-first-epoch-readonly-native-evidence.mjs';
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
test('fixed native GETs, complete jobs/approval/log/compare and exactly one read-only catalog yield no authority',async()=>{
 const f=fixture(),x=await collectFirstEpochReadOnly(finishArgs,f.transport,()=>now);assert.equal(x.canIssue,false);assert.equal(x.chain.B.runId,'10');assert.equal(isCollectedFirstEpochReadOnlyReview(x),true);assert.equal(isCollectedFirstEpochReadOnlyReview({...x}),false);
 assert.equal(f.seen.filter(v=>v[0]==='GET').length,10);assert.equal(f.seen.filter(v=>v[0]==='LOG').length,2);assert.equal(f.seen.filter(v=>v[0]==='READ_ONLY').length,1);
 for(const cause of ['wrongapproval','partialjob','partialcompare','duplicatelog','catalogfalse']){const f=fixture(cause);await assert.rejects(collectFirstEpochReadOnly(finishArgs,f.transport,()=>now));assert.equal(f.seen.filter(v=>v[0]==='READ_ONLY').length,cause==='catalogfalse'?1:0);}
});

test('preapproval history collector has no database route and cannot masquerade as full live catalog',async()=>{
 const f=fixture(),{get,getJobLog}=f.transport,x=await collectFirstEpochPriorEvidence(binding,{get,getJobLog},()=>now);
 assert.equal(x.freshCatalogVerified,false);assert.equal(x.canIssue,false);assert.equal(x.canStart,false);
 assert(isCollectedFirstEpochPriorEvidence(x));assert(!isCollectedFirstEpochReadOnlyReview(x));assert(!isCollectedFirstEpochPriorEvidence({...x}));
 assert(Object.isFrozen(x.evidence.B.approvals[0].user));assert.equal(f.seen.filter(v=>v[0]==='READ_ONLY').length,0);
 assert.equal(f.seen.filter(v=>v[0]==='GET').length,10);assert.equal(f.seen.filter(v=>v[0]==='LOG').length,2);
 await assert.rejects(collectFirstEpochPriorEvidence(binding,f.transport,()=>now),/HISTORICAL_READ_ONLY_TRANSPORT/);
 for(const cause of ['wrongapproval','partialjob','partialcompare','duplicatelog']){
  const a=fixture(cause);await assert.rejects(collectFirstEpochPriorEvidence(binding,{get:a.transport.get,getJobLog:a.transport.getJobLog},()=>now));assert.equal(a.seen.filter(v=>v[0]==='READ_ONLY').length,0);
 }
});
