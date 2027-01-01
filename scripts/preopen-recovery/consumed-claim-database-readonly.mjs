// Read-only query extension of the reviewed fixed discovery. No database
// transport, ticket issuer, new role, or execution permission.
import {discovery} from './plan.mjs';
import { FIXED } from '../season1-dual-admin-atomic-import.mjs';
import { boundedReadback } from '../preopen-first-epoch-native-issuer.mjs';
const need=x=>{if(!x)throw Error('SUCCESSOR_DB_ABSENCE_HOLD')};
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x);
const tables=['preopen_epoch_registration','preopen_epoch_lease_fact','preopen_epoch_revocation','world_writer_lease','runtime_read_seat','world_command_execution_registration','command_submission','authoritative_event'];
export function failedRunAbsencePredicate(failedRun) {
 need(id(failedRun));
 // Deliberately require global empty counts as the existing dedicated World
 // foundation does, not a caller-filtered observation or an empty role result.
 return ['not exists(select from world_v2.preopen_epoch_ticket where native_run_id='+failedRun+')', ...tables.map(t=>'not exists(select from world_v2.'+t+')')].join(' and ');
}
export function renderSuccessorDiscovery(failedRun) {
 const marker='select t.registration_ref,t.native_run_id::text,t.authority_sha256,';
 need(discovery.startsWith('BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY;')&&discovery.endsWith('ROLLBACK;')&&discovery.split(marker).length===2);
 const predicate=failedRunAbsencePredicate(failedRun);
 return discovery.replace(marker,'select ('+predicate+') is true as failed_run_and_runtime_absent, current_setting(\'transaction_read_only\') as transaction_read_only, '+marker.slice(7));
}
export function requireFreshSuccessorDiscovery(rows,pin,now=Date.now()) {
 need(Array.isArray(rows)&&rows.length===1);
 const r=rows[0];
 need(Object.keys(r).sort().join('|')===['failed_run_and_runtime_absent','transaction_read_only','registration_ref','native_run_id','authority_sha256','typed_ticket_sha256','observed_at'].sort().join('|')&&r.failed_run_and_runtime_absent===true&&r.transaction_read_only==='on'&&r.registration_ref===pin.registrationRef&&r.native_run_id===pin.oldRun&&r.authority_sha256===pin.oldAuthority&&r.typed_ticket_sha256===pin.oldTypedTicket);
 const observed=Date.parse(r.observed_at);
 need(Number.isSafeInteger(observed)&&observed<=now&&now-observed<=15000);
 return Object.freeze({classification:'SUCCESSOR_DISCOVERY_REVIEW_ONLY',observedAt:observed,canIssue:false,canRegister:false,canStart:false});
}
// The predicate above must also be evaluated under original World and
// ticket-table lock in a separately reviewed protected transaction; this
// read-only helper does not modify original compile() or supply write SQL.

// Purpose-bound read-only actual provider transport, never called automatically.
export async function collectActualSuccessorDiscovery(pin,token) {
 need(pin&&id(pin.failedRun)&&typeof token==='string'&&token.length>0);
 const sql=renderSuccessorDiscovery(pin.failedRun);
 const response=await fetch('https://api.supabase.com/v1/projects/'+FIXED.projectRef+'/database/query',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(11000),
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({query:sql,read_only:true})
 });
 const result=await boundedReadback(response);
 need(result.outcome==='HTTP_OK');
 return requireFreshSuccessorDiscovery(result.rows,pin,Date.now());
}
