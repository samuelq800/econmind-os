import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {boundedChild} from '../../scripts/preopen-recovery/bounded-readonly-child-review.mjs';
function fixture(code,{signal=new AbortController().signal,timeout=1800,maxBytes=262144,onSpawn}={}){
 let child;const result=boundedChild(process.execPath,['-e',code],signal,{timeout,maxBytes,spawnChild:(...args)=>{child=spawn(...args);onSpawn?.(child);return child}});
 return {result,get child(){return child}};
}
function dead(c){assert(c.pid);assert(c.exitCode!==null||c.signalCode!==null);assert.throws(()=>process.kill(c.pid,0),e=>e.code==='ESRCH')}
test('normal output after close',async()=>{const f=fixture("console.log('ok')");assert.deepEqual(await f.result,{code:0,stdout:'ok\n',stderr:''});dead(f.child)});
test('normal nonzero exit preserves stderr',async()=>{const f=fixture("console.error('diagnostic');process.exitCode=3");assert.deepEqual(await f.result,{code:3,stdout:'',stderr:'diagnostic\n'});dead(f.child)});
test('real child timeout rejects only after close',async()=>{const f=fixture("setInterval(()=>{},1000)",{timeout:100});await assert.rejects(f.result,/HOLD_TIMEOUT/);dead(f.child)});
test('real running child abort rejects only after close',async()=>{const ctrl=new AbortController();const f=fixture("setInterval(()=>{},1000)",{signal:ctrl.signal,onSpawn:c=>c.once('spawn',()=>setTimeout(()=>ctrl.abort(),60))});await assert.rejects(f.result,/HOLD_ABORT/);dead(f.child)});
test('pre-abort does not launch',async()=>{const ctrl=new AbortController();ctrl.abort();let launched=false;const f=fixture("process.exit(0)",{signal:ctrl.signal,onSpawn:()=>launched=true});await assert.rejects(f.result,/HOLD_PRE_ABORT/);assert(!launched)});
test('combined stdout and stderr cap actually terminates process',async()=>{const f=fixture("process.stdout.write('a'.repeat(1000));process.stderr.write('b'.repeat(1000));setInterval(()=>{},1000)",{maxBytes:1500});await assert.rejects(f.result,/HOLD_OUTPUT_LIMIT/);dead(f.child)});
test('nonexistent executable fails closed',async()=>{await assert.rejects(boundedChild('/definitely-absent-econmind-review-fixture',[],new AbortController().signal),/HOLD_SPAWN/)});
test('invalid timeout and cap do not launch',async()=>{for(const opt of [{timeout:2001},{maxBytes:262145}])await assert.rejects(boundedChild(process.execPath,['-e','process.exit(0)'],new AbortController().signal,opt),/HOLD_BOUND/)});
