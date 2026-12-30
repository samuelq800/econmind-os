// Transport helper for fixed read-only probes. The caller owns the allowlist.
// Never invokes a shell. Waits for actual child close before settling.
import {spawn} from 'node:child_process';
const hold=code=>Error('RESIDENT_PROBE_HOLD_'+code);
export function boundedChild(file,args,signal,{timeout=1800,maxBytes=262144,spawnChild=spawn}={}){
 if(!(signal instanceof AbortSignal)||signal.aborted) return Promise.reject(hold('PRE_ABORT'));
 if(!Number.isSafeInteger(timeout)||timeout<1||timeout>2000||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>262144)
  return Promise.reject(hold('BOUND'));
 return new Promise((resolve,reject)=>{
  let child,timer,problem=null,total=0,stdout=[],stderr=[],settled=false;
  const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',onAbort)};
  const stop=(code)=>{
   if(!problem)problem=hold(code);
   if(child?.pid&&child.exitCode===null&&child.signalCode===null){
    try{child.kill('SIGKILL')}catch{/* closure is still required; no success on a kill error */}
   }
  };
  const onAbort=()=>stop('ABORT');
  function data(dst,buf){
   if(problem)return;
   total+=buf.length;
   if(total>maxBytes){stop('OUTPUT_LIMIT');return}
   dst.push(buf);
  }
  try{child=spawnChild(file,args,{shell:false,stdio:['ignore','pipe','pipe'],windowsHide:true})}
  catch{reject(hold('SPAWN'));return}
  child.stdout.on('data',b=>data(stdout,b));child.stderr.on('data',b=>data(stderr,b));
  child.on('error',()=>stop('SPAWN'));
  child.once('close',(code,exitSignal)=>{
   if(settled)return;settled=true;cleanup();
   if(problem||exitSignal||!Number.isInteger(code))return reject(problem??hold('EXEC_SIGNAL'));
   resolve({code,stdout:Buffer.concat(stdout).toString('utf8'),stderr:Buffer.concat(stderr).toString('utf8')});
  });
  signal.addEventListener('abort',onAbort,{once:true});
  timer=setTimeout(()=>stop('TIMEOUT'),timeout);
  if(signal.aborted)onAbort();
 });
}
