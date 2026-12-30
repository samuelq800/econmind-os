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
  const {image,worldId,holderId,registrationRef}=expected;
  const start=clock();let seen=null;
  const outstanding=new Set();
  const remaining=()=>Math.floor(budgetMs-(clock()-start));
  async function waitForNextPoll(){
    const left=remaining();need(left>0,'DEADLINE');
    await sleep(Math.min(pollMs,left));
  }
  async function call(kind,...args){
    const left=remaining(); need(left>0,'DEADLINE');
    const ctrl=new AbortController();let timer;
    outstanding.add(ctrl);
    try{
      // Probe contract: honor abort and terminate bounded subprocesses; this
      // guard does not confer any production authorization on the result.
      const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{ctrl.abort();reject(Error('RESIDENT_REVIEW_HOLD_TIMEOUT_'+kind))},Math.min(callMs,left))});
      const out=await Promise.race([deadline,Promise.resolve().then(()=>probe[kind](...args,ctrl.signal))]);
      need(clock()-start<budgetMs,'DEADLINE');return out;
    } finally {clearTimeout(timer);outstanding.delete(ctrl);ctrl.abort()}
  }
  const binding={worldId,holderId,registrationRef};
  while(clock()-start<budgetMs){
    // Sample the two independent local readers together. The journal stays
    // behind both checks. Never share a sample across polling rounds.
    const pair = [
      call('unit').then(unit=>need(unit==='active'||unit==='activating','UNIT')),
      call('inspect'),
    ];
    let c;
    try {
      [,c] = await Promise.all(pair);
    } catch (error) {
      for (const pending of outstanding) pending.abort();
      // An aborted process can close asynchronously. Finish this bounded
      // round before admitting a retry, preserving the original failure.
      await Promise.allSettled(pair);
      throw error;
    }
    if(c===null){need(seen===null,'LOST');await waitForNextPoll();continue}
    need(id(c.id)&&c.image===image,'IMAGE_ID');
    if(seen===null)seen=c.id;else need(seen===c.id,'REPLACED');
    need(c.state==='created'||c.state==='running','STATE');
    if(c.state==='created'){await waitForNextPoll();continue}
    const journal=await call('journal',seen);
    need(Array.isArray(journal)&&journal.length<=1,'JOURNAL_CARDINALITY');
    if(journal.length===0){await waitForNextPoll();continue}
    // Reuse the exact official parser, including SCRAM effective identity,
    // process/OID, server/backend lineage, exact fields and clock-closed bit.
    const observation=normalizeWriterObservation(journal[0],binding);
    const final=await call('inspect');
    need(final?.id===seen&&final?.image===image&&final?.state==='running'&&await call('unit')==='active','FINAL');
    return Object.freeze({classification:'RESIDENT_OBSERVATION_REVIEW_ONLY',containerId:seen,observation,canIssue:false,canRegister:false,canStart:false});
  }
  fail('DEADLINE');
}
