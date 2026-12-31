/** Native first-epoch controller: preparation and one-use encrypted handoff only.
 * No invocations outside the exact protected workflow; no caller-selected URLs.
 * The issuer independently re-collects production evidence before writing. */
import {appendFile,mkdir,readFile,writeFile,realpath,unlink} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createPrivateKey,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {validateEpochEnvelope} from './preopen-epoch-native-issuer-review.mjs';
import {collectFirstEpochNativePreapprovalReadOnly} from './preopen-first-epoch-protected-readonly-http.mjs';
import {createHandoffChallenge} from './preopen-ticket-encrypted-handoff-review.mjs';
import {githubReadOnly,validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifySeason1NativeRun,verifySeason1NativeApproval} from './world-v2-season1-490-install-review.mjs';
import {issueVirginEpochOnce} from './preopen-first-epoch-native-issuer.mjs';
const repo='samuelq800/econmind-os',base='/repos/'+repo,workflow='.github/workflows/release-world-v2-schema.yml';
const sha=x=>createHash('sha256').update(x).digest('hex');
const reviewHead='30f633014e1babf5ee42fa89c28713f29ab365ad';
const H=/^[a-f0-9]{64}$/,G=/^[a-f0-9]{40}$/,ID=/^[1-9][0-9]{0,15}$/;
const need=(v,c)=>{if(!v)throw Error('NATIVE_EPOCH_CONTROLLER_'+c)};
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===k.slice().sort().join(',');
export function parseNativeEpochInputs(raw,claimed,runId,now=Date.now()){
 need(typeof raw==='string'&&raw.length<=20000&&typeof runId==='string'&&ID.test(runId),'INPUT');
 const x=JSON.parse(raw);
 need(raw===canonical(x)&&exact(x,['envelope','B','C','cEnvelope','cClaimed']),'CANONICAL');
 const v=validateEpochEnvelope(x.envelope,claimed,now),i=x.envelope.intent;
 need(i.authorityEpoch==='1'&&i.priorUnregisteredAttemptRef===null,'VIRGIN');
 for(const b of [x.B,x.C])need(exact(b,['runId','manifestSha256','osCommit','worldCommit','receiptSha256'])&&ID.test(b.runId)&&H.test(b.manifestSha256)&&G.test(b.osCommit)&&G.test(b.worldCommit)&&H.test(b.receiptSha256),'PRIOR_REF');
 need(new Set([runId,x.B.runId,x.C.runId,i.priorLoginRunId]).size===4&&x.cClaimed===x.C.manifestSha256&&exact(x.cEnvelope,['manifest','planSha256'])&&H.test(x.cEnvelope.planSha256)&&sha(canonical(x.cEnvelope))===x.cClaimed&&x.cEnvelope.manifest?.osCommit===x.C.osCommit&&x.cEnvelope.manifest?.worldCommit===x.C.worldCommit&&x.cEnvelope?.manifest?.worldReviewHead===reviewHead&&x.cEnvelope.manifest.priorEpochRunId===x.B.runId&&x.cEnvelope.manifest.priorEpochManifestSha256===x.B.manifestSha256,'HISTORY');
 return {envelope:x.envelope,claimed,binding:{issuerRunId:runId,issuerOsCommit:i.osCommit,issuerWorldCommit:i.worldCommit,B:x.B,C:x.C},cEnvelope:x.cEnvelope,cClaimed:x.cClaimed,hostKeySha256:v.hostKeySha256};
}
async function protectedChallengeCheck(args,e){
 const i=args.envelope.intent;
 need(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY===repo&&e.GITHUB_REPOSITORY_ID==='1308370230'&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.GITHUB_ACTOR_ID==='134145263'&&e.GITHUB_JOB==='season1-native-epoch-protected'&&e.GITHUB_WORKFLOW_REF===repo+'/'+workflow+'@refs/heads/main'&&e.GITHUB_SHA===i.osCommit&&e.GITHUB_WORKFLOW_SHA===i.osCommit&&H.test(e.SEASON1_EPOCH_PREFLIGHT_PROTECTION??'')&&e.GITHUB_TOKEN&&!e.SUPABASE_ACCESS_TOKEN,'CHALLENGE_CONTEXT');
 const get=githubReadOnly(e.GITHUB_TOKEN),route=base+'/actions/runs/'+e.GITHUB_RUN_ID;
 const [run,approvals,main,env,policies]=await Promise.all([route,route+'/approvals',base+'/branches/main',base+'/environments/supabase-production',base+'/environments/supabase-production/deployment-branch-policies?per_page=100'].map(get));
 need(String(run.id)===e.GITHUB_RUN_ID&&main.commit?.sha===i.osCommit&&validateProtection(env,policies,{environmentId:29683682828})===e.SEASON1_EPOCH_PREFLIGHT_PROTECTION,'CHALLENGE_PROTECTION');
 verifySeason1NativeRun({osCommit:i.osCommit,dispatcherId:134145263,workflowPath:workflow},{run,mainCommit:main.commit.sha});
 verifySeason1NativeApproval({authorizedManifestSha256:args.claimed},{run,approvals},args.claimed,'Season 1 native PREOPEN epoch issuance '+args.claimed);
}
export async function historicalSources(e){
 const root=path.resolve(e.RUNNER_TEMP,'world-native-preopen-c-history');
 need(await realpath(root)===root&&execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:10000}).trim()===reviewHead&&!execFileSync('git',['-C',root,'status','--porcelain=v1','--untracked-files=all'],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:10000}).trim(),'HISTORIC_CHECKOUT');
 const dir=path.join(root,'docs/reviews/preopen-recovery-20261224');
 const {readFoundationSources,renderContinuousEpochFoundationReview}=await import(pathToFileURL(path.join(dir,'continuous-epoch-foundation-renderer.mjs')));
 const {reviewFreshContinuousFoundationCatalog}=await import(pathToFileURL(path.join(dir,'continuous-fresh-core-catalog-review.mjs')));
 const parts=readFoundationSources(root),{clock:clockHead,...rest}=parts.parts;
 const catalog=reviewFreshContinuousFoundationCatalog({...parts.base,clockHead,...rest});
 return {foundationReviewSql:renderContinuousEpochFoundationReview(parts).sql,preflight:catalog.preflight,postflight:catalog.postflight,bOwnerSql:await readFile(path.join(dir,'preopen-epoch-owner-review-candidate.sql'),'utf8'),bLegacySql:await readFile(path.join(root,'database/proposals/preopen-owner/registered-preopen.sql'),'utf8')};
}
export async function handoffGet(route,token,allow404=false,timeoutMs=8000){
 need(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=8000,'HANDOFF_WINDOW');
 const r=await fetch('https://api.github.com'+route,{method:'GET',redirect:'error',signal:AbortSignal.timeout(timeoutMs),headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
 if(allow404&&r.status===404)return null;
 need(r.status===200,'HANDOFF_HTTP');
 const reader=r.body?.getReader();need(reader,'HANDOFF_STREAM');
 const chunks=[];let size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>60000){await reader.cancel().catch(()=>{});throw Error('NATIVE_EPOCH_CONTROLLER_HANDOFF_LIMIT')}chunks.push(value)}}finally{reader.releaseLock()}
 return JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks,size)));
}
// The challenge is opened only after fetching and validating the fresh evidence.
// Leave 45 s for that work and preserve the original 90 s floor before intent expiry.
// Neither this polling deadline nor the existence of a ref authorizes issuance.
export async function waitForHandoffRef({branch,challengeExpiresAt,intentExpiresAt},readRef,clock=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const stop=Math.min(Date.parse(challengeExpiresAt)-45_000,Date.parse(intentExpiresAt)-90_000);
 need(Number.isSafeInteger(stop),'HANDOFF_WINDOW');
 while(clock()<stop){
  const ref=await readRef();
  const remaining=stop-clock();
  if(remaining<=0)break;
  if(ref!==null){
   need(ref?.ref==='refs/heads/'+branch&&G.test(ref.object?.sha??''),'HANDOFF_REF');
   return ref;
  }
  await sleep(Math.min(1500,remaining));
 }
 throw Error('NATIVE_EPOCH_CONTROLLER_HANDOFF_TIMEOUT');
}

// Return only fixed review codes. Never log error text, response bodies or handoff values.
const publicCodes=new Set([
 'INPUT','CANONICAL','VIRGIN','PRIOR_REF','HISTORY','CHALLENGE_CONTEXT','CHALLENGE_PROTECTION',
 'HISTORIC_CHECKOUT','HANDOFF_HTTP','HANDOFF_STREAM','HANDOFF_LIMIT','PREFLIGHT','EXECUTION_CONTEXT',
 'HANDOFF_REF','HANDOFF_FILE','HANDOFF_BYTES','RECONCILE_NEVER_REPLAY','HANDOFF_TIMEOUT',
 'HANDOFF_WINDOW','FIRST_ATTEMPT_REQUIRED',
].map(code=>'NATIVE_EPOCH_CONTROLLER_'+code).concat([
 'FIRST_EPOCH_CHECKOUT_GIT_ROOT','FIRST_EPOCH_CHECKOUT_GIT','FIRST_EPOCH_CHECKOUT_DIRTY_OR_WRONG_HEAD',
 'FIRST_EPOCH_CHECKOUT_EXACT_REAL_ROOT','FIRST_EPOCH_CHECKOUT_OWNER_CANDIDATE_SHA256',
 'FIRST_EPOCH_HTTP_GET_RESPONSE','FIRST_EPOCH_HTTP_LOG_REDIRECT','FIRST_EPOCH_HTTP_LOG_RESPONSE',
 'FIRST_EPOCH_HTTP_BODY_JSON','FIRST_EPOCH_HTTP_BODY_LIMIT','FIRST_EPOCH_HTTP_PRIOR_LOGIN_STEPS',
 'FIRST_EPOCH_NATIVE_READ_ONLY_RECEIPT_HASH','FIRST_EPOCH_COLLECTOR_READBACK_PIN',
 'PREOPEN_TICKET_REVIEW_WINDOW','PREOPEN_EPOCH_NATIVE_GATE_HANDOFF_BINDING',
 'NATIVE_VIRGIN_EPOCH_SEALED_PLAN','NATIVE_VIRGIN_EPOCH_READBACK','NATIVE_VIRGIN_EPOCH_GUARD_ORDER',
 'FIRST_EPOCH_HTTP_CATALOG_RESPONSE','FIRST_EPOCH_HTTP_CURRENT_HEAD','FIRST_EPOCH_HTTP_PROTECTION_DRIFT',
 'FIRST_EPOCH_COLLECTOR_ACTUAL_CATALOG','FIRST_EPOCH_COLLECTOR_EXACT_RESPONSE','FIRST_EPOCH_COLLECTOR_ROW_TIME',
 'EPOCH_INSTALL_CHAIN_FRESH_CATALOG',
 'FIRST_EPOCH_COLLECTED_SEAL_VIRGIN_CATALOG','PREOPEN_HANDOFF_EXPIRY','PREOPEN_HANDOFF_PAYLOAD_BINDING',
 'PREOPEN_NATIVE_EPOCH_REVIEW_STALE_OBSERVATION','PREOPEN_NATIVE_EPOCH_REVIEW_STALE_SNAPSHOT',
 'PREOPEN_WRITER_OBSERVATION_INVALID','NATIVE_VIRGIN_EPOCH_ACTUAL_READBACK_PREFLIGHT',
]));
export function nativeEpochFailureCode(error){
 const code=error?.message;
 return publicCodes.has(code)?code:'NATIVE_EPOCH_CONTROLLER_FAILED_CLOSED';
}
async function main(mode){
 const e=process.env;
 need(e.GITHUB_RUN_ATTEMPT==='1','FIRST_ATTEMPT_REQUIRED');
 const args=parseNativeEpochInputs(e.SEASON1_NATIVE_EPOCH_ISSUANCE,e.SEASON1_MANIFEST_SHA256,e.GITHUB_RUN_ID);
 const dir=path.resolve(e.RUNNER_TEMP,'first-epoch-handoff');
 if(mode==='preflight'){
  const r=await collectFirstEpochNativePreapprovalReadOnly(args);
  need(r.canIssue===false&&H.test(r.protection),'PREFLIGHT');
  await appendFile(e.GITHUB_OUTPUT,'environment=supabase-production\nprotection='+r.protection+'\n');return;
 }
 if(mode==='challenge'){
  await protectedChallengeCheck(args,e);await mkdir(dir,{mode:0o700});
  const c=createHandoffChallenge({runId:e.GITHUB_RUN_ID,intentSha256:args.claimed,hostKeySha256:args.hostKeySha256,expiresAt:new Date(Math.min(Date.now()+175000,Date.parse(args.envelope.intent.expiresAt)-30000)).toISOString()});
  await writeFile(path.join(dir,'challenge.json'),JSON.stringify(c.challenge),{flag:'wx',mode:0o600});
  await writeFile(path.join(dir,'recipient.pem'),c.recipientPrivateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});
  console.log('FIRST_EPOCH_PROTECTED_CHALLENGE_READY');return;
 }
 need(mode==='execute'&&e.GITHUB_JOB==='season1-native-epoch-protected'&&e.SUPABASE_ACCESS_TOKEN,'EXECUTION_CONTEXT');
 const c=JSON.parse(await readFile(path.join(dir,'challenge.json'),'utf8')),key=createPrivateKey(await readFile(path.join(dir,'recipient.pem')));
 // Remove the only on-disk recipient private key before any network write.
 await unlink(path.join(dir,'recipient.pem'));
 const branch='preopen-handoff/'+args.claimed+'/'+e.GITHUB_RUN_ID;
 const ref=await waitForHandoffRef({branch,challengeExpiresAt:c.expiresAt,intentExpiresAt:args.envelope.intent.expiresAt},
  ()=>handoffGet(base+'/git/ref/heads/'+branch,e.GITHUB_TOKEN,true));
 console.log('FIRST_EPOCH_HANDOFF_REF_FOUND');
 const file=await handoffGet(base+'/contents/preopen-handoff.json?ref='+ref.object.sha,e.GITHUB_TOKEN);
 need(file.type==='file'&&file.encoding==='base64'&&Number.isInteger(file.size)&&file.size>0&&file.size<=20000,'HANDOFF_FILE');
 const raw=Buffer.from(file.content,'base64');need(raw.length===file.size,'HANDOFF_BYTES');
 console.log('FIRST_EPOCH_HANDOFF_BYTES_RECEIVED');
 const cSources=await historicalSources(e);
 console.log('FIRST_EPOCH_HISTORICAL_SOURCES_READY');
 const result=await issueVirginEpochOnce({...args,cSources,handoff:{raw,challenge:c,recipientPrivateKey:key}});
 console.log(JSON.stringify(result));need(result.exactPermit===true,'RECONCILE_NEVER_REPLAY');
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main(process.argv[2]).catch(e=>{console.error(nativeEpochFailureCode(e));process.exitCode=1});
