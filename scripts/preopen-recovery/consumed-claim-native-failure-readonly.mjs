// Read-only native failure collector; no production transport/write.
import {createHash} from 'node:crypto';
import {jsonGet,getJobLog} from '../preopen-first-epoch-protected-readonly-http.mjs';
import {verifySeason1NativeApproval} from '../world-v2-season1-490-install-review.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=x=>{if(!x)throw Error('SUCCESSOR_NATIVE_FAILURE_HOLD')};
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const commit=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const base='/repos/samuelq800/econmind-os';
export function reviewFailedRunLog(log,failedRun) {
 need(typeof log==='string'&&log.length>0&&log.length<=4000000&&id(failedRun));
 const lines=log.split(/\r?\n/).map(x=>x.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s+/,'').trim());
 const artifact=lines.flatMap((x,i)=>x.startsWith('Artifact preopen-recovery-arm-'+failedRun+' successfully finalized. Artifact ID ')?[i]:[]);
 const hold=lines.flatMap((x,i)=>x==='RECOVERY_HOLD_NEVER_REPLAY'?[i]:[]);
 const cleanup=lines.flatMap((x,i)=>x==='Cleaning up orphan processes'?[i]:[]);
 need(artifact.length===1&&hold.length===1&&cleanup.length===1&&artifact[0]<hold[0]&&hold[0]<cleanup[0]);
 need(!log.includes('RECOVERY_ISSUE_BOUNDARY_NEVER_REPLAY')&&!log.includes('RECOVERY_REGISTER_BOUNDARY_NEVER_REPLAY')&&!log.includes('"exactPermit"')&&!log.includes('"registrationsAttempted"'));
 return Object.freeze({logSha:sha(log),issueBoundaryCount:0,registerBoundaryCount:0,canIssue:false,canRegister:false,canStart:false});
}
export async function collectActualFailedRecovery(pin,token) {
 // pin must be derived by an independent protected approval; this collector
 // does not trust a caller-supplied pin as permission to run any future write.
 need(pin&&id(pin.failedRun)&&id(pin.jobId)&&hash(pin.failedManifest)&&hash(pin.expectedLogSha)&&commit(pin.osCommit)&&typeof token==='string'&&token.length>0);
 const route=base+'/actions/runs/'+pin.failedRun;
 const get=async p=>(await jsonGet(p,token,fetch)).body;
 const [run,approvals,jobs,log]=await Promise.all([get(route),get(route+'/approvals'),get(route+'/jobs?per_page=100'),getJobLog(base+'/actions/jobs/'+pin.jobId+'/logs',token,fetch)]);
 need(String(run.id)===pin.failedRun&&run.run_attempt===1&&run.status==='completed'&&run.conclusion==='failure'&&run.path==='.github/workflows/recover-preopen-epoch1.yml'&&run.head_branch==='main'&&run.event==='workflow_dispatch'&&run.head_sha===pin.osCommit&&run.repository?.id===1308370230&&run.head_repository?.id===1308370230&&run.actor?.id===134145263&&run.triggering_actor?.id===134145263);
 verifySeason1NativeApproval({authorizedManifestSha256:pin.failedManifest},{run,approvals},pin.failedManifest,'Season 1 PREOPEN epoch1 recovery '+pin.failedManifest);
 need(Array.isArray(jobs.jobs)&&jobs.total_count===jobs.jobs.length);
 const p=jobs.jobs.filter(x=>x.name==='epoch1-recovery-preflight'),j=jobs.jobs.filter(x=>x.name==='season1-native-epoch-protected');
 need(p.length===1&&p[0].status==='completed'&&p[0].conclusion==='success'&&j.length===1&&String(j[0].id)===pin.jobId&&String(j[0].run_id)===pin.failedRun&&j[0].run_attempt===1&&j[0].status==='completed'&&j[0].conclusion==='failure'&&j[0].head_sha===pin.osCommit);
 const t=reviewFailedRunLog(log,pin.failedRun);need(t.logSha===pin.expectedLogSha);
 return Object.freeze({...t,classification:'NATIVE_FAILED_RECOVERY_READ_ONLY',failedRun:pin.failedRun,observedAt:Date.now()});
}
