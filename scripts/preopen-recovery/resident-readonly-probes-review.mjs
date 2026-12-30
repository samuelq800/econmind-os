// Candidate Linux read-only probes. Import does nothing. No start/stop/exec,
// secrets, claim state, arbitrary command arguments, shell, or database access.
import {boundedChild} from './bounded-readonly-child-review.mjs';
const units=Object.freeze(['econmind-world-api.service','econmind-world-recovery.service']),name='econmind-world-api';
const systemctl='/usr/bin/systemctl',docker='/usr/bin/docker';
const fail=code=>{throw Error('RESIDENT_PROBE_HOLD_'+code)};
const need=(v,c)=>{if(!v)fail(c)};
const id=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&new Date(x).toISOString()===x;
export function execReadOnly(file,args,signal){
  need((file===systemctl||file===docker)&&Array.isArray(args)&&signal instanceof AbortSignal,'COMMAND');
  // Only the three fixed read-only command shapes. No generic Docker CLI.
  const u=file===systemctl&&units.some(unit=>JSON.stringify(args)===JSON.stringify(['show','--property=ActiveState','--value',unit]));
  const i=file===docker&&JSON.stringify(args)===JSON.stringify(['container','inspect','--format','{{.Id}} {{.Image}} {{.State.Status}}',name]);
  const l=file===docker&&args.length===5&&args[0]==='logs'&&args[1]==='--timestamps'&&args[2]==='--since'&&iso(args[3])&&id(args[4]);
  need(u||i||l,'COMMAND_SHAPE');
  return boundedChild(file,args,signal);
}
export function createReadOnlyProbe(armedAt,{execute=execReadOnly,now=()=>Date.now(),service}={}){
  need(Number.isSafeInteger(armedAt)&&armedAt<=now()&&now()-armedAt<=55000,'ARM_TIME');
  // Explicit binding, never switch to another unit if the approved launcher fails.
  need(units.includes(service),'SERVICE_BINDING');
  const since=new Date(armedAt).toISOString();
  const checked=async(file,args,signal)=>{
    need(signal instanceof AbortSignal&&!signal.aborted,'SIGNAL');
    need(now()-armedAt<55000,'ARM_EXPIRED');
    const r=await execute(file,args,signal);
    need(r&&Number.isInteger(r.code)&&typeof r.stdout==='string'&&typeof r.stderr==='string','RESULT');
    need(now()-armedAt<55000,'ARM_EXPIRED');
    return r;
  };
  return Object.freeze({
    async unit(signal){
      const r=await checked(systemctl,['show','--property=ActiveState','--value',service],signal);
      need(r.code===0&&!r.stderr.trim(),'UNIT');
      const state=r.stdout.trim();need(/^[a-z]+$/.test(state),'UNIT_FORMAT');return state;
    },
    async inspect(signal){
      const r=await checked(docker,['container','inspect','--format','{{.Id}} {{.Image}} {{.State.Status}}',name],signal);
      if(r.code===1&&!r.stdout.trim()&&/^Error: No such (?:object|container): econmind-world-api\s*$/.test(r.stderr))return null;
      need(r.code===0&&!r.stderr.trim(),'INSPECT');
      const m=/^([a-f0-9]{64}) (sha256:[a-f0-9]{64}) ([a-z]+)$/.exec(r.stdout.trim());need(m,'INSPECT_FORMAT');
      return {id:m[1],image:m[2],state:m[3]};
    },
    async journal(containerId,signal){
      need(id(containerId),'CONTAINER_ID');
      const r=await checked(docker,['logs','--timestamps','--since',since,containerId],signal);
      need(r.code===0,'JOURNAL');
      const entries=[];
      // Docker transports original stdout/stderr separately. Neither is printed.
      for(const line of (r.stdout+'\n'+r.stderr).split(/\r?\n/)){
        if(!line.includes('PREOPEN_SESSION_AWAITING_REGISTRATION'))continue;
        const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z) (\{.*\})$/.exec(line);
        need(match,'JOURNAL_RECORD');
        const t=Date.parse(match[1]);need(Number.isFinite(t)&&t>=armedAt&&t<=now(),'JOURNAL_TIME');
        let j;try{j=JSON.parse(match[2])}catch{fail('JOURNAL_JSON')}
        need(j?.event==='PREOPEN_SESSION_AWAITING_REGISTRATION','JOURNAL_EVENT');
        entries.push(j);need(entries.length<=1,'JOURNAL_CARDINALITY');
      }
      return entries;
    }
  });
}
