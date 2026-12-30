import assert from 'node:assert/strict';
import {observeResident} from '../../scripts/preopen-recovery/resident-readiness-review.mjs';
const id='a'.repeat(64),image='sha256:'+'b'.repeat(64);
const expected={image,worldId:'WORLD_POSTWAR_GCU_OPENING_20261029_V1',holderId:'HOLDER_TEST',registrationRef:'REF_TEST'};
const event={event:'PREOPEN_SESSION_AWAITING_REGISTRATION',worldId:expected.worldId,holder:expected.holderId,registrationRef:expected.registrationRef,clockStarted:false,writerSession:{login:'world_v2_preopen_writer',effective_login:'world_v2_preopen_writer',auth:'scram-sha-256:world_v2_preopen_writer',login_oid:'123',session_pid:124,server_start:'2026-01-01 00:00:00+00',backend_start:'2026-01-01 00:00:01+00',read_only:'off'}};
const row={id,image,state:'running'};
function go({states=[row],events=[[event]],units=['active']}={}){
 let time=0,i=0,j=0,k=0;
 return observeResident({unit:async()=>units[Math.min(k++,units.length-1)],inspect:async()=>states[Math.min(i++,states.length-1)],journal:async x=>{assert.equal(x,id);return events[Math.min(j++,events.length-1)]}},expected,{budgetMs:1000,pollMs:100,clock:()=>time,sleep:async ms=>{time+=ms}});
}
assert.equal((await go()).canIssue,false);
assert.equal((await go({states:[null,{...row,state:'created'},row,row],events:[[],[event]]})).containerId,id);
const tests=[
 ['unit failed',{units:['failed']}],
 ['wrong image',{states:[{...row,image:'sha256:'+'c'.repeat(64)}]}],
 ['wrong id',{states:[{...row,id:'bad'}]}],
 ['exited',{states:[{...row,state:'exited'}]}],
 ['paused',{states:[{...row,state:'paused'}]}],
 ['missing forever',{states:[null]}],
 ['created forever',{states:[{...row,state:'created'}]}],
 ['empty journal',{events:[[]]}],
 ['duplicate journal',{events:[[event,event]]}],
 ['wrong world',{events:[[{...event,worldId:'wrong'}]]}],
 ['wrong registration',{events:[[{...event,registrationRef:'wrong'}]]}],
 ['wrong holder',{events:[[{...event,holder:'wrong'}]]}],
 ['clock started',{events:[[{...event,clockStarted:true}]]}],
 ['wrong login',{events:[[{...event,writerSession:{...event.writerSession,login:'postgres'}}]]}],
 ['wrong effective login',{events:[[{...event,writerSession:{...event.writerSession,effective_login:'postgres'}}]]}],
 ['wrong auth',{events:[[{...event,writerSession:{...event.writerSession,auth:'trust'}}]]}],
 ['readonly',{events:[[{...event,writerSession:{...event.writerSession,read_only:'on'}}]]}],
 ['wrong oid',{events:[[{...event,writerSession:{...event.writerSession,login_oid:'0'}}]]}],
 ['wrong pid',{events:[[{...event,writerSession:{...event.writerSession,session_pid:0}}]]}],
 ['inverted times',{events:[[{...event,writerSession:{...event.writerSession,server_start:'2026-01-02 00:00:00+00'}}]]}],
 ['extra journal field',{events:[[{...event,extra:true}]]}],
 ['lost before journal',{states:[row,null],events:[[]]}],
 ['replaced before journal',{states:[row,{...row,id:'d'.repeat(64)}],events:[[]]}],
 ['replaced after journal',{states:[row,{...row,id:'d'.repeat(64)}]}],
 ['stopped after journal',{states:[row,{...row,state:'exited'}]}]
];
for(const [name,input] of tests){await assert.rejects(go(input),/RESIDENT_REVIEW_HOLD_|PREOPEN_WRITER_OBSERVATION_INVALID/);console.log('REJECT',name)}
let stopped=false;
await assert.rejects(observeResident({unit:signal=>new Promise(()=>signal.addEventListener('abort',()=>{stopped=true})),inspect:async()=>row,journal:async()=>[event]},expected,{budgetMs:150,callMs:20}),/TIMEOUT_unit/);
assert.equal(stopped,true);
console.log('28/28 source-bound isolated checks passed; review only.');
