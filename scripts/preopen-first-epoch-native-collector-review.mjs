/** Read-only review adapter: no fetch, credential, dispatch, mutation, or permit authority.
 * Caller must independently collect exact native job metadata and protected step logs.
 * The C plan is reconstructed from the historical approved envelope, not regenerated
 * with a new expiry. Its existing readback query is the only SQL this adapter exposes. */
import {createHash} from 'node:crypto';
import {sealFreshFoundationPlan,classifyFoundationReadback} from './continuous-foundation-install-plan.mjs';
import {reviewFirstEpochInstallChain} from './preopen-epoch-install-chain-review.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const canonical=x=>JSON.stringify(x,Object.keys(x).sort());
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===k.slice().sort().join(',');
const need=(x,c)=>{if(!x)throw Error('FIRST_EPOCH_COLLECTOR_'+c)};
const g=/^[a-f0-9]{40}$/,h=/^[a-f0-9]{64}$/;
const sealed=new WeakMap();
export function normalizeExactCompare(from,to,response,complete){
 need(typeof from==='string'&&typeof to==='string'&&g.test(from)&&g.test(to)&&complete===true&&response?.base_commit?.sha===from&&response?.merge_base_commit?.sha===from&&response.behind_by===0&&Number.isSafeInteger(response.ahead_by)&&response.ahead_by===response.total_commits&&Array.isArray(response.commits)&&response.commits.length===response.total_commits,'COMPARE');
 const same=from===to;
 need(response.status===(same?'identical':'ahead')&&(same?response.commits.length===0:response.commits.length>0&&response.commits.at(-1)?.sha===to)&&response.commits.every(c=>typeof c.sha==='string'&&g.test(c.sha))&&new Set(response.commits.map(c=>c.sha)).size===response.commits.length,'COMPARE_EXACT_END');
 return Object.freeze({from,to,status:response.status,behind_by:0,ahead_by:response.ahead_by,total_commits:response.total_commits,lastCommit:to,complete:true});
}
export function parseExactInstallReceipt(type,protectedStepLog){
 need(['B','C'].includes(type)&&typeof protectedStepLog==='string'&&protectedStepLog.length<=4_000_000,'LOG');
 const keys=['writeOutcome','exactInstalledH0','neverReplay','canStart',type==='B'?'canIssue':'canInstall'];
 const matches=[];
 for(const line of protectedStepLog.split(/\r?\n/)){
  // Native Actions logs prefix lines with timestamps. Never execute content.
  const m=line.match(/^(?:\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z\s+)?(\{[^\r\n]+\})\s*$/);
  if(!m)continue;
  let v;try{v=JSON.parse(m[1]);}catch{continue;}
  if(v&&Object.hasOwn(v,'exactInstalledH0'))matches.push(v);
 }
 need(matches.length===1&&exact(matches[0],keys)&&matches[0].exactInstalledH0===true&&matches[0].neverReplay===true&&matches[0].canStart===false&&matches[0][type==='B'?'canIssue':'canInstall']===false&&['HTTP_OK','TRANSPORT_UNKNOWN_OR_REJECTED'].includes(matches[0].writeOutcome),'EXACT_RECEIPT');
 return Object.freeze({receipt:Object.freeze(matches[0]),receiptSha256:sha(canonical(matches[0]))});
}
export function prepareFirstEpochCatalogReview({binding,cEnvelope,cClaimed,cSources,cRunCreatedAt}){
 need(exact(binding,['issuerRunId','issuerOsCommit','issuerWorldCommit','B','C'])&&h.test(cClaimed)&&cClaimed===binding.C?.manifestSha256&&cEnvelope?.manifest?.osCommit===binding.C?.osCommit&&cEnvelope?.manifest?.worldCommit===binding.C?.worldCommit&&cEnvelope?.manifest?.priorEpochRunId===binding.B?.runId&&cEnvelope?.manifest?.priorEpochManifestSha256===binding.B?.manifestSha256,'C_PRIOR_BINDING');
 need(typeof cRunCreatedAt==='string'&&Number.isFinite(Date.parse(cRunCreatedAt)),'C_RUN_CREATED');
 const p=sealFreshFoundationPlan(cEnvelope,cClaimed,cSources,Date.parse(cRunCreatedAt));
 need(!p.readback.includes(';')&&sha(p.readback)===p.readbackSha256,'READBACK_PIN');
 const query=`select q.*, to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as observed_at from (${p.readback}) q`;
 const out=Object.freeze({classification:'FIRST_EPOCH_FRESH_CATALOG_REVIEW_ONLY',query,querySha256:sha(query),read_only:true,canIssue:false,canStart:false});
 sealed.set(out,{p,binding:structuredClone(binding),cRunCreatedAt});return out;
}
export function finishFirstEpochCatalogReview(plan,response,priorEvidence,now=Date.now()){
 const s=sealed.get(plan);
 need(s&&priorEvidence?.C?.run?.created_at===s.cRunCreatedAt,'EXACT_HISTORICAL_RUN_CREATED_AT');
 need(s&&plan.read_only===true&&sha(plan.query)===plan.querySha256&&exact(response,['querySha256','readOnly','rows'])&&response.querySha256===plan.querySha256&&response.readOnly===true&&Array.isArray(response.rows)&&response.rows.length===1,'EXACT_RESPONSE');
 const row=response.rows[0],observedAt=row?.observed_at;
 need(exact(row,['fresh_core_postflight','read_only','target','baseline','exact_b','observed_at'])&&typeof observedAt==='string'&&Number.isFinite(Date.parse(observedAt))&&new Date(Date.parse(observedAt)).toISOString()===observedAt,'ROW_TIME');
 const {observed_at,...rest}=row;
 need(classifyFoundationReadback(s.p,[rest]).exactInstalledH0===true,'ACTUAL_CATALOG');
 // exact_b includes the full scoped B 16/4 catalog with no raw history;
 // baseline requires true target, no ticket/lease/commands/seats/events.
 // The locked empty checkpoint is separately required inside the issuer review SQL.
 const catalog=Object.freeze({observedAt,read_only:true,targetVerified:true,BFull16of16:true,BFull4of4:true,CFull17of17:true,CFull27of27:true,H0:true,noPermit:true,noLease:true,noRuntime:true});
 const binding=Object.freeze({...s.binding,catalogReceiptSha256:sha(canonical(catalog))});
 return Object.freeze({binding,catalog,chain:reviewFirstEpochInstallChain(binding,{...priorEvidence,catalog},now),canIssue:false,canStart:false});
}
