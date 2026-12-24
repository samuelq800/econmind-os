/** Review-only dependency chain before the FIRST epoch issuance.
 * Native runner must independently collect GitHub metadata, approvals, job
 * outcomes, exact commit ancestry, and current production catalog receipt.
 * This module has no network, database, credential or issuance capability. */
import{createHash}from'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const exact=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(',')===k.slice().sort().join(',');
const h=/^[a-f0-9]{64}$/,g=/^[a-f0-9]{40}$/,id=/^[1-9][0-9]{0,15}$/;
const need=(v,c)=>{if(!v)throw Error('EPOCH_INSTALL_CHAIN_'+c)};
const REPO=1308370230,ACTOR=134145263,OWNER=258837680,ENV=29683682828,WF='.github/workflows/release-world-v2-schema.yml';
const types=Object.freeze({B:'Season 1 native PREOPEN epoch installation ',C:'Season 1 native continuous foundation installation '});
const bkeys=['writeOutcome','exactInstalledH0','neverReplay','canIssue','canStart'];
const ckeys=['writeOutcome','exactInstalledH0','neverReplay','canInstall','canStart'];
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
const gitTime=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x));
const canonical=x=>JSON.stringify(x,Object.keys(x).sort());
function verifyPrior(type,ref,e){
 need(exact(ref,['runId','manifestSha256','osCommit','worldCommit','receiptSha256'])&&typeof ref.runId==='string'&&id.test(ref.runId)&&h.test(ref.manifestSha256)&&h.test(ref.receiptSha256)&&g.test(ref.osCommit)&&g.test(ref.worldCommit),'REF_'+type);
 const r=e?.run,j=e?.job,ap=e?.approvals,receipt=e?.receipt;
 need(String(r?.id)===ref.runId&&r.run_attempt===1&&r.status==='completed'&&r.conclusion==='success'&&r.path===WF&&r.head_branch==='main'&&r.event==='workflow_dispatch'&&r.head_sha===ref.osCommit&&r.repository?.id===REPO&&r.head_repository?.id===REPO&&r.actor?.id===ACTOR&&r.triggering_actor?.id===ACTOR&&r.display_title===types[type]+ref.manifestSha256&&gitTime(r.created_at)&&gitTime(r.updated_at)&&Date.parse(r.updated_at)>=Date.parse(r.created_at),'NATIVE_RUN_'+type);
 const relevant=Array.isArray(ap)?ap.filter(x=>x.environments?.some(v=>v.id===ENV&&v.name==='supabase-production')):[];
 need(relevant.length===1&&relevant[0].state==='approved'&&relevant[0].user?.id===OWNER,'NATIVE_APPROVAL_'+type);
 need(j&&String(j.run_id)===ref.runId&&j.run_attempt===1&&j.head_sha===ref.osCommit&&typeof j.id==='number'&&j.status==='completed'&&j.conclusion==='success'&&gitTime(j.completed_at)&&Date.parse(j.completed_at)>=Date.parse(r.created_at)&&Date.parse(j.completed_at)<=Date.parse(r.updated_at),'PROTECTED_JOB_'+type);
 // The exact job name is independent native metadata, not a user-provided claim.
 const expectedName=type==='B'?'season1-native-epoch-install-protected':'season1-native-continuous-foundation-protected';
 need(j.name===expectedName,'JOB_NAME_'+type);
 const stepNames=type==='B'?['Seal B schema only after native protected approval','Install exact empty B schema once; read only reconcile; never activate']:['Seal C foundation only after native protected approval','Install exact empty C foundation once; read only reconcile; never activate'];
 need(Array.isArray(j.steps)&&stepNames.every(name=>{const s=j.steps.filter(x=>x.name===name);return s.length===1&&s[0].status==='completed'&&s[0].conclusion==='success';}),'PROTECTED_STEPS_'+type);
 need(exact(receipt,type==='B'?bkeys:ckeys)&&sha(canonical(receipt))===ref.receiptSha256&&receipt.exactInstalledH0===true&&receipt.neverReplay===true&&receipt.canStart===false&&(type==='B'?receipt.canIssue===false:receipt.canInstall===false)&&['HTTP_OK','TRANSPORT_UNKNOWN_OR_REJECTED'].includes(receipt.writeOutcome),'RECEIPT_'+type);
 return Object.freeze({runId:ref.runId,manifestSha256:ref.manifestSha256,osCommit:ref.osCommit,worldCommit:ref.worldCommit,receiptSha256:ref.receiptSha256,completedAt:j.completed_at});
}
// Historical provenance preflight is intentionally incapable of claiming a
 // fresh database catalog, issuing a ticket, or replacing the protected check.
export function reviewFirstEpochPriorInstallEvidence(binding,evidence,now=Date.now()){
 need(exact(binding,['issuerRunId','issuerOsCommit','issuerWorldCommit','B','C'])&&typeof binding.issuerRunId==='string'&&id.test(binding.issuerRunId)&&[binding.issuerOsCommit,binding.issuerWorldCommit].every(v=>g.test(v)),'BINDING');
 const B=verifyPrior('B',binding.B,evidence?.B),C=verifyPrior('C',binding.C,evidence?.C);
 need(new Set([binding.issuerRunId,B.runId,C.runId]).size===3&&Date.parse(B.completedAt)<=Date.parse(evidence.C.run.created_at)&&Date.parse(C.completedAt)<=now,'ORDER');
 const ancestry=evidence?.ancestry;
 const edges={BToIssuerOs:[B.osCommit,binding.issuerOsCommit],CToIssuerOs:[C.osCommit,binding.issuerOsCommit],BToIssuerWorld:[B.worldCommit,binding.issuerWorldCommit],CToIssuerWorld:[C.worldCommit,binding.issuerWorldCommit]};
 need(exact(ancestry,Object.keys(edges))&&Object.entries(edges).every(([k,[from,to]])=>{const x=ancestry[k];return exact(x,['from','to','status','behind_by','ahead_by','total_commits','lastCommit','complete'])&&x.from===from&&x.to===to&&x.behind_by===0&&x.complete===true&&Number.isSafeInteger(x.ahead_by)&&x.ahead_by===x.total_commits&&x.lastCommit===to&&x.status===(from===to?'identical':'ahead')&&(from===to?x.ahead_by===0:x.ahead_by>0)}),'ANCESTRY');
 return Object.freeze({classification:'FIRST_EPOCH_PRIOR_INSTALL_PREFLIGHT_REVIEW_ONLY',B,C,freshCatalogVerified:false,canIssue:false,canRegister:false,canStart:false});
}
export function reviewFirstEpochInstallChain(binding,evidence,now=Date.now()){
 need(exact(binding,['issuerRunId','issuerOsCommit','issuerWorldCommit','B','C','catalogReceiptSha256'])&&h.test(binding.catalogReceiptSha256),'BINDING');
 const {catalogReceiptSha256,...priorBinding}=binding,{B,C}=reviewFirstEpochPriorInstallEvidence(priorBinding,evidence,now);
 const cat=evidence?.catalog;
 need(exact(cat,['observedAt','read_only','targetVerified','BFull16of16','BFull4of4','CFull17of17','CFull27of27','H0','noPermit','noLease','noRuntime'])&&iso(cat.observedAt)&&Date.parse(cat.observedAt)<=now&&now-Date.parse(cat.observedAt)<=90000&&Date.parse(cat.observedAt)>=Date.parse(C.completedAt)&&Object.entries(cat).filter(([k])=>k!=='observedAt').every(([,v])=>v===true)&&sha(canonical(cat))===binding.catalogReceiptSha256,'FRESH_CATALOG');
 return Object.freeze({classification:'FIRST_EPOCH_INSTALL_CHAIN_REVIEW_ONLY',B,C,catalogReceiptSha256:binding.catalogReceiptSha256,canIssue:false,canRegister:false,canStart:false});
}
