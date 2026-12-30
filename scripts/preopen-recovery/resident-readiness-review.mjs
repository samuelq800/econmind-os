// Source-review candidate, never starts a service, signs, grants approval, or writes.
// Actual protected caller must independently verify ARM/claim and authorize startup.
import {performance} from 'node:perf_hooks';
import {normalizeWriterObservation} from '../preopen-ticket-writer-observation-review.mjs';
const fail=(code)=>{throw Error('RESIDENT_REVIEW_HOLD_'+code)};
const need=(v,c)=>{if(!v)fail(c)};
const id=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export async function observeResident(probe,expected,{budgetMs=18000,callMs=1500,pollMs=150,clock=()=>performance.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  need(Number.isSafeInteger(budgetMs)&&budgetMs>0&&budgetMs<=20000&&Number.isSafeInteger(callMs)&&callMs>0&&callMs<=2000&&Number.isSafeInteger(pollMs)&&pollMs>0&&pollMs<=500,'BUDGET');
  need(expected&&/^sha256:[a-f0-9]{64}$/.test(expected.image)&&typeof expected.worldId==='string'&&typeof expected.holderId==='string'&&typeof expected.registrationRef==='string','EXPECTED');
  const start=clock();let seen=null;
  async function call(kind,...args){
    const left=Math.floor(budgetMs-(clock()-start)); need(left>0,'DEADLINE');
    const ctrl=new AbortController();let timer;
    try{
      // Probe contract: honor abort and terminate bounded subprocesses; this
      // guard does not confer any production authorization on the result.
      const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{ctrl.abort();reject(Error('RESIDENT_REVIEW_HOLD_TIMEOUT_'+kind))},Math.min(callMs,left))});
      const out=await Promise.race([deadline,Promise.resolve().then(()=>probe[kind](...args,ctrl.signal))]);
      need(clock()-start<budgetMs,'DEADLINE');return out;
    } finally {clearTimeout(timer);ctrl.abort()}
  }
  const binding={worldId:expected.worldId,holderId:expected.holderId,registrationRef:expected.registrationRef};
  while(clock()-start<budgetMs){
    const unit=await call('unit');need(unit==='active'||unit==='activating','UNIT');
    const c=await call('inspect');
    if(c===null){need(seen===null,'LOST');await sleep(pollMs);continue}
    need(id(c.id)&&c.image===expected.image,'IMAGE_ID');
    if(seen===null)seen=c.id;else need(seen===c.id,'REPLACED');
    need(c.state==='created'||c.state==='running','STATE');
    if(c.state==='created'){await sleep(pollMs);continue}
    const journal=await call('journal',seen);
    need(Array.isArray(journal)&&journal.length<=1,'JOURNAL_CARDINALITY');
    if(journal.length===0){await sleep(pollMs);continue}
    // Reuse the exact official parser, including SCRAM effective identity,
    // process/OID, server/backend lineage, exact fields and clock-closed bit.
    const observation=normalizeWriterObservation(journal[0],binding);
    const final=await call('inspect');
    need(final?.id===seen&&final?.image===expected.image&&final?.state==='running'&&await call('unit')==='active','FINAL');
    return Object.freeze({classification:'RESIDENT_OBSERVATION_REVIEW_ONLY',containerId:seen,observation,canIssue:false,canRegister:false,canStart:false});
  }
  fail('DEADLINE');
}
