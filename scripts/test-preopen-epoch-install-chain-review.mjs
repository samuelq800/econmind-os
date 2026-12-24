import test from'node:test';import assert from'node:assert/strict';import{createHash}from'node:crypto';import{reviewFirstEpochInstallChain}from'./preopen-epoch-install-chain-review.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x,Object.keys(x).sort())).digest('hex');
const now=Date.parse('2026-12-25T01:00:00.000Z'),g=x=>x.repeat(40),h=x=>x.repeat(64);
const prior=(type,runId,osCommit,worldCommit,manifestSha256,start,end)=>{
 const receipt={writeOutcome:'HTTP_OK',exactInstalledH0:true,neverReplay:true,canStart:false,[type==='B'?'canIssue':'canInstall']:false};
 const ref={runId,osCommit,worldCommit,manifestSha256,receiptSha256:sha(receipt)};
 const run={id:Number(runId),run_attempt:1,status:'completed',conclusion:'success',path:'.github/workflows/release-world-v2-schema.yml',head_branch:'main',event:'workflow_dispatch',head_sha:osCommit,repository:{id:1308370230},head_repository:{id:1308370230},actor:{id:134145263},triggering_actor:{id:134145263},display_title:(type==='B'?'Season 1 native PREOPEN epoch installation ':'Season 1 native continuous foundation installation ')+manifestSha256,created_at:start,updated_at:end};
 return{ref,evidence:{run,approvals:[{environments:[{id:29683682828,name:'supabase-production'}],state:'approved',user:{id:258837680}}],job:{run_id:Number(runId),run_attempt:1,head_sha:osCommit,id:Number(runId)+100,status:'completed',conclusion:'success',completed_at:end,steps:(type==='B'?['Seal B schema only after native protected approval','Install exact empty B schema once; read only reconcile; never activate']:['Seal C foundation only after native protected approval','Install exact empty C foundation once; read only reconcile; never activate']).map(name=>({name,status:'completed',conclusion:'success'})),name:type==='B'?'season1-native-epoch-install-protected':'season1-native-continuous-foundation-protected'},receipt}};
};
const B=prior('B','11',g('a'),g('d'),h('1'),'2026-12-25T00:50:00Z','2026-12-25T00:51:00Z');
const C=prior('C','12',g('b'),g('d'),h('2'),'2026-12-25T00:52:00Z','2026-12-25T00:53:00Z');
const cat={observedAt:'2026-12-25T00:59:30.000Z',read_only:true,targetVerified:true,BFull16of16:true,BFull4of4:true,CFull17of17:true,CFull27of27:true,H0:true,noPermit:true,noLease:true,noRuntime:true};
const binding={issuerRunId:'13',issuerOsCommit:g('c'),issuerWorldCommit:g('d'),B:B.ref,C:C.ref,catalogReceiptSha256:sha(cat)};
const edge=(from,to)=>({from,to,status:from===to?'identical':'ahead',behind_by:0,ahead_by:from===to?0:1,total_commits:from===to?0:1,lastCommit:to,complete:true});
const e={B:B.evidence,C:C.evidence,ancestry:{BToIssuerOs:edge(g('a'),g('c')),CToIssuerOs:edge(g('b'),g('c')),BToIssuerWorld:edge(g('d'),g('d')),CToIssuerWorld:edge(g('d'),g('d'))},catalog:cat};
test('exact prior install approvals, ordered runs and fresh full pre-issuance catalog classified review only',()=>{
 const p=reviewFirstEpochInstallChain(binding,e,now);assert.equal(p.canIssue,false);assert.equal(p.canStart,false);assert.equal(p.B.runId,'11');assert.equal(p.C.runId,'12');
});
test('prior wrong route, wrong approval, job or lineage, missing catalog or replay denied',()=>{
 for(const modify of [x=>x.B.run.display_title='old',x=>x.B.run.run_attempt=2,x=>x.B.approvals[0].user.id=134145263,x=>x.C.job.name='another',x=>x.C.job.head_sha=g('e'),x=>x.B.job.steps[1].conclusion='skipped',x=>x.C.job.steps.push(x.C.job.steps[0]),x=>x.ancestry.CToIssuerOs.complete=false,x=>x.ancestry.CToIssuerOs.lastCommit=g('e'),x=>x.C.receipt.exactInstalledH0=false,x=>x.C.run.created_at='2026-12-25T00:49:00Z',x=>x.ancestry.BToIssuerOs.from=g('e'),x=>x.ancestry.CToIssuerWorld.behind_by=1,x=>x.catalog.BFull16of16=false,x=>x.catalog.noPermit=false,x=>x.catalog.observedAt='2026-12-25T00:58:00.000Z']){
  const bad=structuredClone(e);modify(bad);assert.throws(()=>reviewFirstEpochInstallChain(binding,bad,now));
 }
 assert.throws(()=>reviewFirstEpochInstallChain({...binding,issuerRunId:'11'},e,now));
});
