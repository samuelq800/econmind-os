/** Native V2 first-epoch issuance adapter. No dispatch or START path.
 * This module may only be called in the separately approved protected job.
 * The existing review helpers retain their abort/rollback-only semantics.
 * No caller-provided SQL, URL, result, fetch or clock is accepted. */
import {createHash} from 'node:crypto';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {collectMeasuredProtectedFirstEpochNativeContext,sealMeasuredAuthenticatedFirstEpochContext,consumeMeasuredFirstEpochRollbackSql} from './preopen-first-epoch-protected-readonly-http.mjs';
import {classifyEpochReconciliation} from './preopen-epoch-executor-review.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const need=(v,c)=>{if(!v)throw Error('NATIVE_VIRGIN_EPOCH_'+c)};
const marker="do $review$ begin raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH'; end $review$;";
const active=new Set();
function once(s,a,b){need(s.split(a).length===2,'EXACT_MARKER');return s.replace(a,()=>b);}
/** Pure compiler for the separate protected executor. It is not an approval.
 * All transaction guards and the exact native insert remain byte-identical. */
export function compileVirginEpochTransaction(plan,sql,runId){
 need(plan?.classification==='PROTECTED_EPOCH_EXECUTOR_PLAN_REVIEW_ONLY'&&plan.canIssue===false&&plan.canRegister===false&&plan.canStart===false&&plan.binding?.runId===runId&&hash(JSON.stringify(plan.binding))===plan.bindingSha256&&plan.maxWriteAttempts===1,'SEALED_PLAN');
 need(typeof sql==='string'&&hash(sql)===plan.binding.reviewSqlSha256&&sql.startsWith('begin isolation level read committed;\n'+marker+'\n')&&sql.endsWith('\nrollback;\n')&&!/\bcommit\s*;|grant create on schema|grant world_v2_admission_owner/i.test(sql),'REVIEW_SQL');
 need(sql.split('insert into world_v2.preopen_epoch_ticket(').length===2&&sql.includes('world_v2.review_preopen_epoch_issuer_checkpoint(')&&sql.includes('world_v2.assert_preopen_epoch_issuer_sources(')&&sql.includes('PREOPEN_EPOCH_NATIVE_READBACK'),'TRANSACTION_GUARDS');
 const before=sql.indexOf('world_v2.review_preopen_epoch_issuer_checkpoint('),source=sql.indexOf('world_v2.assert_preopen_epoch_issuer_sources('),insert=sql.indexOf('insert into world_v2.preopen_epoch_ticket('),after=sql.indexOf('PREOPEN_EPOCH_NATIVE_READBACK');
 need(before<source&&source<insert&&insert<after&&sql.includes('PREOPEN_EPOCH_NATIVE_ACTUAL_490_H0_REQUIRED'),'GUARD_ORDER');
 const r=plan.readback;
 need(r?.read_only===true&&r?.neverReplay===true&&r.sha256===plan.binding.readbackSha256&&hash(r.sql)===r.sha256&&r.sql.startsWith('select world_v2.verify_preopen_epoch_issued_permit_full(')&&r.sql.endsWith(') as exact_permit')&&!/;|\b(insert|update|delete|commit|grant)\b/i.test(r.sql),'READBACK');
 let transaction=once(sql,marker,'-- measured signed native intent and protected approval verified by executor');
 transaction=once(transaction,'\nrollback;\n','\ncommit;\n');
 need(transaction.endsWith('\ncommit;\n')&&!transaction.includes('REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH')&&transaction.split('commit;').length===2,'COMMIT_SHAPE');
 const readOnlyTransaction="BEGIN READ ONLY; "+r.sql+"; ROLLBACK;";
 return Object.freeze({transaction,transactionSha256:hash(transaction),readback:r,readOnlyTransaction,readOnlyTransactionSha256:hash(readOnlyTransaction)});
}
export function verifyVirginReadbackPreflight(before){
 const row=Array.isArray(before?.rows)&&before.rows.length===1?before.rows[0]:null;
 need(before?.outcome==='HTTP_OK'&&row&&Object.getPrototypeOf(row)===Object.prototype&&Object.keys(row).join(',')==='exact_permit'&&row.exact_permit===false,'ACTUAL_READBACK_PREFLIGHT');
 return true;
}
export async function boundedReadback(response){
 // Both completed query statuses still require the exact permit row.
 if(response.status!==200&&response.status!==201)return {outcome:'HTTP_REJECTED',rows:[]};
 const len=response.headers.get('content-length');
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>10000))throw Error('READBACK_LIMIT');
 const reader=response.body?.getReader();need(reader,'READBACK_STREAM');
 const chunks=[];let count=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;need(value instanceof Uint8Array,'READBACK_BYTES');count+=value.byteLength;if(count>10000){await reader.cancel().catch(()=>{});throw Error('READBACK_LIMIT')}chunks.push(value)}}finally{reader.releaseLock()}
 const rows=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,count)));
 return {outcome:'HTTP_OK',rows};
}
/** Authenticated production caller only. The protected workflow must deliver
 * the immutable prior C envelope, measured clean checkouts and encrypted signed
 * handoff. No use of synthetic request injection or fake environment. */
export async function issueVirginEpochOnce({envelope,claimed,binding,cEnvelope,cClaimed,cSources,handoff}){
 const e=process.env,i=envelope?.intent,id=e.GITHUB_RUN_ID;
 need(e.GITHUB_ACTIONS==='true'&&e.GITHUB_JOB==='season1-native-epoch-protected'&&e.GITHUB_RUN_ATTEMPT==='1'&&i?.authorityEpoch==='1'&&i.priorUnregisteredAttemptRef===null&&typeof e.SUPABASE_ACCESS_TOKEN==='string'&&e.SUPABASE_ACCESS_TOKEN.length>0&&typeof e.GITHUB_TOKEN==='string'&&e.GITHUB_TOKEN.length>0,'PROTECTED_VIRGIN_CONTEXT');
 const attempt=id+':'+claimed;need(!active.has(attempt),'ATTEMPT_ALREADY_USED');active.add(attempt);
 const nativeContext=await collectMeasuredProtectedFirstEpochNativeContext({envelope,claimed,binding,cEnvelope,cClaimed,cSources},globalThis.fetch,Date.now);
 console.log('FIRST_EPOCH_CURRENT_EVIDENCE_VERIFIED');
 const seal=sealMeasuredAuthenticatedFirstEpochContext({nativeContext,envelope,claimed,handoff,consumed:new Set()},Date.now());
 console.log('FIRST_EPOCH_SIGNED_CONTEXT_SEALED');
 const sql=consumeMeasuredFirstEpochRollbackSql(seal);
 const plan=seal.plan,compiled=compileVirginEpochTransaction(plan,sql,id);
 const url='https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query';
 const headers={Authorization:'Bearer '+e.SUPABASE_ACCESS_TOKEN,'Content-Type':'application/json'};
 const readPermit=async(timeout)=>{
  need(hash(compiled.readOnlyTransaction)===compiled.readOnlyTransactionSha256&&compiled.readOnlyTransaction==="BEGIN READ ONLY; "+compiled.readback.sql+"; ROLLBACK;",'PINNED_READ_ONLY_TRANSACTION');
  // The Supabase read_only transport uses supabase_read_only_user, which is
  // intentionally denied this postgres-only verifier. Use the already approved
  // protected login, in a separate explicit READ ONLY transaction; the original
  // function itself checks postgres, read_only, isolation, and exact permit.
  const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),headers,body:JSON.stringify({query:compiled.readOnlyTransaction,read_only:false})});
  return boundedReadback(r);
 };
 // Before attempting the single write, the identical verified readback must
 // execute successfully and reject the not-yet-issued permit. An inaccessible
 // function, wrong identity, ambiguous response or existing permit stops here.
 console.log('FIRST_EPOCH_READ_ONLY_PREFLIGHT_BEGIN');
 const before=await readPermit(10000);
 verifyVirginReadbackPreflight(before);
 console.log('FIRST_EPOCH_SINGLE_ATTEMPT_BOUNDARY');
 let outcome='TRANSPORT_UNKNOWN';
 // Write is attempted exactly once. Never follow redirects or repeat on 403/5xx.
 try{const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),headers,body:JSON.stringify({query:compiled.transaction,read_only:false})});
 outcome=r.ok?'HTTP_OK':'HTTP_REJECTED';await r.body?.cancel().catch(()=>{});}catch{}
 let result={outcome:'TRANSPORT_UNKNOWN',rows:[]};
 // Readback even after rejected/unknown/timeout; never return SQL or secret.
 try{result=await readPermit(20000)}catch{}
 const reconciliation=classifyEpochReconciliation(plan,{bindingSha256:plan.bindingSha256,writes:1,writeOutcome:outcome,readback:{querySha256:compiled.readback.sha256,readOnly:true,...result}});
 return Object.freeze({classification:reconciliation.classification,exactPermit:reconciliation.exactPermit,neverReplay:true,writes:1,transactionSha256:compiled.transactionSha256,bindingSha256:plan.bindingSha256,canRegister:false,canStart:false});
}
