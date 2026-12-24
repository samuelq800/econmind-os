/** Source-only native evidence adapter, no credentials or write route.
 * Every request is a fixed GET route or the previously reviewed read-only catalog
 * query. External transport must be supplied by a separately protected runner.
 */
import {normalizeExactCompare,parseExactInstallReceipt,prepareFirstEpochCatalogReview,finishFirstEpochCatalogReview} from './preopen-first-epoch-native-collector-review.mjs';
const os='/repos/samuelq800/econmind-os',world='/repos/samuelq800/econmind-os-world-simulation';
const id=/^[1-9][0-9]{0,15}$/,g=/^[a-f0-9]{40}$/,h=/^[a-f0-9]{64}$/;
const need=(x,c)=>{if(!x)throw Error('FIRST_EPOCH_NATIVE_READ_ONLY_'+c)};
const exact=(x,ks)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===ks.slice().sort().join(',');
const verified=new WeakSet(),historyVerified=new WeakSet();
// Detached, deeply immutable JSON evidence. Never advertise shallow brand as authority.
function frozenJson(x,seen=new WeakSet()){
 if(x===null||['string','boolean','number'].includes(typeof x))return x;
 need(x&&typeof x==='object'&&(Array.isArray(x)||Object.getPrototypeOf(x)===Object.prototype)&&!seen.has(x),'EVIDENCE_JSON');
 seen.add(x);for(const v of Object.values(x))frozenJson(v,seen);return Object.freeze(x);
}
const wf='.github/workflows/release-world-v2-schema.yml';
const cfg=Object.freeze({B:{title:'Season 1 native PREOPEN epoch installation ',job:'season1-native-epoch-install-protected',steps:['Seal B schema only after native protected approval','Install exact empty B schema once; read only reconcile; never activate']},C:{title:'Season 1 native continuous foundation installation ',job:'season1-native-continuous-foundation-protected',steps:['Seal C foundation only after native protected approval','Install exact empty C foundation once; read only reconcile; never activate']}});
const validateRef=r=>exact(r,['runId','manifestSha256','receiptSha256','osCommit','worldCommit'])&&typeof r.runId==='string'&&id.test(r.runId)&&h.test(r.manifestSha256)&&h.test(r.receiptSha256)&&g.test(r.osCommit)&&g.test(r.worldCommit);
async function fetchPrior(type,ref,transport){
 const route=os+'/actions/runs/'+ref.runId,c=cfg[type];
 const [run,ap,jobs]=await Promise.all([transport.get(route),transport.get(route+'/approvals'),transport.get(route+'/jobs?per_page=100')]);
 for(const x of [run,ap,jobs])need(exact(x,['body','hasNext'])&&x.hasNext===false,'COMPLETE_RESPONSE');
 const r=run.body,a=ap.body,j=jobs.body;
 need(String(r?.id)===ref.runId&&r.run_attempt===1&&r.status==='completed'&&r.conclusion==='success'&&r.path===wf&&r.head_branch==='main'&&r.event==='workflow_dispatch'&&r.head_sha===ref.osCommit&&r.display_title===c.title+ref.manifestSha256&&r.repository?.id===1308370230&&r.head_repository?.id===1308370230&&r.actor?.id===134145263&&r.triggering_actor?.id===134145263,'RUN');
 const approvals=Array.isArray(a)?a.filter(v=>v.environments?.some(e=>e.id===29683682828&&e.name==='supabase-production')):[];
 need(approvals.length===1&&approvals[0].state==='approved'&&approvals[0].user?.id===258837680,'APPROVAL');
 need(Array.isArray(j?.jobs)&&j.total_count===j.jobs.length,'JOB_LIST');
 const matches=j.jobs.filter(v=>v.name===c.job);need(matches.length===1,'JOB_DUPLICATE');
 const job=matches[0];need(job.status==='completed'&&job.conclusion==='success'&&String(job.run_id)===ref.runId&&job.run_attempt===1&&job.head_sha===ref.osCommit&&Number.isSafeInteger(job.id)&&job.id>0&&Array.isArray(job.steps)&&c.steps.every(name=>{const s=job.steps.filter(v=>v.name===name);return s.length===1&&s[0].status==='completed'&&s[0].conclusion==='success'}),'JOB_STEP');
 const log=await transport.getJobLog(os+'/actions/jobs/'+job.id+'/logs');
 need(typeof log==='string','JOB_LOG');const parsed=parseExactInstallReceipt(type,log);
 need(parsed.receiptSha256===ref.receiptSha256,'RECEIPT_HASH');
 return Object.freeze({run:r,approvals:a,job,receipt:parsed.receipt});
}
export async function collectFirstEpochPriorEvidence(binding,transport,clock=Date.now){
 binding=frozenJson(structuredClone(binding));
 need(exact(binding,['issuerRunId','issuerOsCommit','issuerWorldCommit','B','C'])&&id.test(binding.issuerRunId)&&g.test(binding.issuerOsCommit)&&g.test(binding.issuerWorldCommit)&&validateRef(binding.B)&&validateRef(binding.C)&&new Set([binding.issuerRunId,binding.B.runId,binding.C.runId]).size===3,'BINDING');
 need(exact(transport,['get','getJobLog'])&&Object.values(transport).every(v=>typeof v==='function')&&typeof clock==='function','HISTORICAL_READ_ONLY_TRANSPORT');
 const [B,C]=await Promise.all([fetchPrior('B',binding.B,transport),fetchPrior('C',binding.C,transport)]);
 need(Date.parse(B.job.completed_at)<=Date.parse(C.run.created_at)&&Date.parse(C.job.completed_at)<=clock(),'RUN_ORDER');
 const pairs={BToIssuerOs:[os,binding.B.osCommit,binding.issuerOsCommit],CToIssuerOs:[os,binding.C.osCommit,binding.issuerOsCommit],BToIssuerWorld:[world,binding.B.worldCommit,binding.issuerWorldCommit],CToIssuerWorld:[world,binding.C.worldCommit,binding.issuerWorldCommit]};
 const ancestry=Object.fromEntries(await Promise.all(Object.entries(pairs).map(async([k,[repo,from,to]])=>{const v=await transport.get(repo+'/compare/'+from+'...'+to+'?per_page=100');need(exact(v,['body','hasNext'])&&v.hasNext===false,'COMPARE_PAGINATION');return[k,normalizeExactCompare(from,to,v.body,true)]})));
 const result=frozenJson(structuredClone({classification:'FIRST_EPOCH_PRIOR_EVIDENCE_REVIEW_ONLY',binding,evidence:{B,C,ancestry},freshCatalogVerified:false,canIssue:false,canStart:false}));
 historyVerified.add(result);return result;
}
export const isCollectedFirstEpochPriorEvidence=x=>historyVerified.has(x);
export async function collectFirstEpochReadOnly({binding,cEnvelope,cClaimed,cSources},transport,clock=Date.now){
 need(exact(transport,['get','getJobLog','readCatalog'])&&Object.values(transport).every(v=>typeof v==='function')&&typeof clock==='function','READ_ONLY_TRANSPORT');
 // Freeze a detached dispatch binding before network awaits. The protected
 // path recollects historical evidence; a preflight result cannot be reused.
 const history=await collectFirstEpochPriorEvidence(binding,{get:transport.get,getJobLog:transport.getJobLog},clock);
 const {B,C,ancestry}=history.evidence;binding=history.binding;
 const plan=prepareFirstEpochCatalogReview({binding,cEnvelope,cClaimed,cSources,cRunCreatedAt:C.run.created_at});
 const receipt=await transport.readCatalog(Object.freeze({query:plan.query,querySha256:plan.querySha256,readOnly:true}));
 const evidence={B,C,ancestry};
 const out=finishFirstEpochCatalogReview(plan,receipt,evidence,clock());
 const collected=frozenJson(structuredClone({classification:'FIRST_EPOCH_READONLY_NATIVE_EVIDENCE_REVIEW_ONLY',firstEpochInstallBinding:out.binding,firstEpochInstallEvidence:Object.freeze({...evidence,catalog:out.catalog}),catalogQuerySha256:plan.querySha256,chain:out.chain,canIssue:false,canStart:false}));
 verified.add(collected);return collected;
}
export const isCollectedFirstEpochReadOnlyReview=x=>verified.has(x);
