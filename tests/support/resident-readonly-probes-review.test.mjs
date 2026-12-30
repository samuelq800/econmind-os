import assert from 'node:assert/strict';
import {createReadOnlyProbe,execReadOnly} from '../../scripts/preopen-recovery/resident-readonly-probes-review.mjs';
let now=Date.now(),armed=now-1000;const stamp=new Date(now-100).toISOString();
const id='a'.repeat(64),image='sha256:'+'b'.repeat(64),signal=new AbortController().signal;
const ok=(stdout='',stderr='')=>({code:0,stdout,stderr});
const result=(r)=>createReadOnlyProbe(armed,{execute:async()=>r,now:()=>now,service:"econmind-world-api.service"});
const line=stamp+' '+JSON.stringify({event:'PREOPEN_SESSION_AWAITING_REGISTRATION'});
assert.equal(await result(ok('active\n')).unit(signal),'active');
assert.deepEqual(await result(ok(id+' '+image+' running\n')).inspect(signal),{id,image,state:'running'});
assert.equal(await result({code:1,stdout:'',stderr:'Error: No such object: econmind-world-api\n'}).inspect(signal),null);
assert.deepEqual(await result(ok(line+'\n')).journal(id,signal),[{event:'PREOPEN_SESSION_AWAITING_REGISTRATION'}]);
assert.deepEqual(await result(ok('arbitrary startup note\n')).journal(id,signal),[]);
let recorded=[];const exact=createReadOnlyProbe(armed,{execute:async(f,a)=>{recorded.push([f,a]);return f.endsWith('systemctl')?ok('active'):a[0]==='logs'?ok():ok(id+' '+image+' running')},now:()=>now,service:"econmind-world-api.service"});
await exact.unit(signal);await exact.inspect(signal);await exact.journal(id,signal);
assert.deepEqual(recorded,[['/usr/bin/systemctl',['show','--property=ActiveState','--value','econmind-world-api.service']],['/usr/bin/docker',['container','inspect','--format','{{.Id}} {{.Image}} {{.State.Status}}','econmind-world-api']],['/usr/bin/docker',['logs','--timestamps','--since',new Date(armed).toISOString(),id]]]);
const cases=[
 ['denied docker',{code:1,stdout:'',stderr:'permission denied'},p=>p.inspect(signal)],
 ['no object wrong name',{code:1,stdout:'',stderr:'Error: No such object: other'},p=>p.inspect(signal)],
 ['unexpected inspect',ok('{}'),p=>p.inspect(signal)],
 ['unrecognized state',ok('active failed'),p=>p.unit(signal)],
 ['duplicate logs',ok(line+'\n'+line),p=>p.journal(id,signal)],
 ['invalid journal',ok(stamp+' PREOPEN_SESSION_AWAITING_REGISTRATION'),p=>p.journal(id,signal)],
 ['invalid json',ok(stamp+' {PREOPEN_SESSION_AWAITING_REGISTRATION}'),p=>p.journal(id,signal)],
 ['wrong event',ok(stamp+' {"event":"other","note":"PREOPEN_SESSION_AWAITING_REGISTRATION"}'),p=>p.journal(id,signal)],
 ['stale',ok(new Date(armed-1).toISOString()+' '+JSON.stringify({event:'PREOPEN_SESSION_AWAITING_REGISTRATION'})),p=>p.journal(id,signal)],
 ['future',ok(new Date(now+1).toISOString()+' '+JSON.stringify({event:'PREOPEN_SESSION_AWAITING_REGISTRATION'})),p=>p.journal(id,signal)],
 ['wrong ID',ok(line),p=>p.journal('bad',signal)]
];
for(const [n,r,fn] of cases){await assert.rejects(fn(result(r)),/RESIDENT_PROBE_HOLD_/);console.log('REJECT',n)}
assert.throws(()=>execReadOnly('/usr/bin/docker',['start','econmind-world-api'],signal),/COMMAND_SHAPE/);
assert.throws(()=>execReadOnly('/bin/sh',['-c','true'],signal),/COMMAND/);
const expired=result(ok('active'));now=armed+55001;await assert.rejects(expired.unit(signal),/ARM_EXPIRED/);
console.log('20/20 exact read-only probe boundary checks passed; no Docker or systemctl launched.');

// Real host evidence identified recovery.service as the current one-shot launcher.
// Simulated statuses only, not evidence that the production caller used this module.
let reads=[];
const mock=async (f,a)=>{ reads.push(a.at(-1)); return ok(a.at(-1)==="econmind-world-recovery.service"?"active":"failed"); };
const selected=createReadOnlyProbe(armed=Date.now()-1000,{execute:mock,now:Date.now,service:"econmind-world-recovery.service"});
assert.equal(await selected.unit(signal),"active");
const old=createReadOnlyProbe(armed,{execute:mock,now:Date.now,service:"econmind-world-api.service"});
assert.equal(await old.unit(signal),"failed");
assert.deepEqual(reads,["econmind-world-recovery.service","econmind-world-api.service"]);
assert.throws(()=>createReadOnlyProbe(armed,{execute:mock,now:Date.now}),/SERVICE_BINDING/);
assert.throws(()=>createReadOnlyProbe(armed,{execute:mock,now:Date.now,service:"sshd.service"}),/SERVICE_BINDING/);
assert.throws(()=>execReadOnly("/usr/bin/systemctl",["show","--property=ActiveState","--value","sshd.service"],signal),/COMMAND_SHAPE/);
assert.throws(()=>execReadOnly("/usr/bin/systemctl",["stop","econmind-world-recovery.service"],signal),/COMMAND_SHAPE/);
console.log("7 assertions: explicit service-binding checks passed; no fallback, no systemctl or Docker execution.");
