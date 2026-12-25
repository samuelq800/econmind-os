import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {createHash,createPrivateKey} from 'node:crypto';
import path from 'node:path';
import {createHandoffChallenge,openWriterHandoff,hostKeySha256} from './preopen-ticket-encrypted-handoff-review.mjs';
import {normalizeWriterJournal} from './preopen-ticket-writer-observation-review.mjs';
const e=process.env, mode=process.argv[2], repo='samuelq800/econmind-os';
const need=(v,c)=>{if(!v)throw Error('REHEARSAL_'+c)};
need(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY===repo&&e.GITHUB_REF==='refs/heads/dot/preopen-handoff-rehearsal-20261225'&&e.GITHUB_RUN_ATTEMPT==='1'&&!e.SUPABASE_ACCESS_TOKEN,'SCOPE');
const pub='MCowBQYDK2VwAyEABNEGpIHe5zX/Gcq/OGkiqtHXVm241a2900spy9+O2rs=',d=path.join(e.RUNNER_TEMP,'virgin-handoff-rehearsal');
const h=x=>createHash('sha256').update(x).digest('hex');
if(mode==='prepare'){
  await mkdir(d,{mode:0o700});
  const c=createHandoffChallenge({runId:e.GITHUB_RUN_ID,intentSha256:h('REHEARSAL_ONLY:'+e.GITHUB_RUN_ID+':'+e.GITHUB_SHA),hostKeySha256:hostKeySha256(pub),expiresAt:new Date(Date.now()+175000).toISOString()});
  await writeFile(path.join(d,'challenge.json'),JSON.stringify(c.challenge),{mode:0o600,flag:'wx'});
  await writeFile(path.join(d,'recipient.pem'),c.recipientPrivateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600,flag:'wx'});
  console.log('REHEARSAL_PUBLIC_CHALLENGE_ONLY');
}else{
  need(mode==='verify'&&e.GITHUB_TOKEN,'MODE');
  const c=JSON.parse(await readFile(path.join(d,'challenge.json'),'utf8')), key=createPrivateKey(await readFile(path.join(d,'recipient.pem')));
  await unlink(path.join(d,'recipient.pem'));
  const base='https://api.github.com/repos/'+repo, branch='preopen-rehearsal/'+e.GITHUB_RUN_ID;
  async function get(route,missing=false){const r=await fetch(base+route,{redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+e.GITHUB_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});if(missing&&r.status===404)return null;need(r.status===200,'HTTP');const t=await r.text();need(t.length<=60000,'LIMIT');return JSON.parse(t);}
  let ref;while(Date.now()<Date.parse(c.expiresAt)-60000){ref=await get('/git/ref/heads/'+branch,true);if(ref)break;await new Promise(r=>setTimeout(r,1500));}
  need(ref?.ref==='refs/heads/'+branch&&/^[0-9a-f]{40}$/.test(ref.object?.sha??''),'REF');
  const f=await get('/contents/rehearsal-handoff.json?ref='+ref.object.sha);
  need(f.type==='file'&&f.encoding==='base64'&&f.size>0&&f.size<=20000,'FILE');
  const raw=Buffer.from(f.content,'base64');need(raw.length===f.size,'BYTES');
  const opened=openWriterHandoff(raw,c,key,pub,new Set(),Date.now());
  normalizeWriterJournal(opened.journal,{worldId:'WORLD_POSTWAR_GCU_OPENING_20261029_V1',registrationRef:'REHEARSAL_REG_1',holderId:'REHEARSAL_HOLDER_1'});
  need(opened.canIssue===false&&opened.canRegister===false&&opened.canStart===false,'AUTHORITY');
  console.log(JSON.stringify({classification:'REAL_GITHUB_ARTIFACT_SEOUL_HANDOFF_REHEARSAL_ONLY',challengeToReadMs:Date.now()-(Date.parse(c.expiresAt)-175000),observationToReadMs:Date.now()-Date.parse(opened.observedAt),remainingMs:Date.parse(c.expiresAt)-Date.now(),signature:true,canIssue:false,canRegister:false,canStart:false}));
}
// Second isolated attempt: transfer byte-exact encrypted envelope via a file, not terminal copy.
