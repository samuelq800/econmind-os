// Separate successor signer. Old files are read-only. New durable slot is
// permanent for the predecessor; failure or crash consumes it as well.
// Requires actual independently approved fresh outer manifest and arm.
import fs from 'node:fs';import path from 'node:path';
import {createPrivateKey,createPublicKey,sign,verify,createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {old,need,validateDispatch} from './evidence.mjs';
import {successorParse} from './consumed-claim-successor-context.mjs';
import {verifyOriginalClaimRecords,readOriginalClaimEnvelope} from './consumed-claim-original-host-readonly.mjs';
import {sealWriterHandoff,openWriterHandoff,hostKeySha256} from '../preopen-ticket-encrypted-handoff-review.mjs';
import {normalizeWriterJournal} from '../preopen-ticket-writer-observation-review.mjs';
const enc=x=>Buffer.from(JSON.stringify(x)),sha=x=>createHash('sha256').update(x).digest('hex');
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join('|')===[...k].sort().join('|');
const b64=x=>{need(typeof x==='string','SUCCESSOR_B64');const b=Buffer.from(x,'base64');need(b.toString('base64')===x,'SUCCESSOR_B64');return b};
function historical(a,oldManifest,oldArm){
 need(Buffer.isBuffer(oldManifest)&&Buffer.isBuffer(oldArm)&&oldManifest.length<=20000&&oldArm.length<=1024&&sha(oldManifest)===a.outer.failedManifest&&sha(oldArm)===a.outer.oldArmSha256,'SUCCESSOR_HISTORICAL_BYTES');
 const arm=JSON.parse(oldArm);
 need(enc(arm).equals(oldArm)&&Number.isSafeInteger(arm.armedAt),'SUCCESSOR_HISTORICAL_ARM');
 const m=validateDispatch(oldManifest.toString('utf8'),a.outer.failedManifest,arm.armedAt);
 need(m.hostKeySha256===a.hostKeySha256&&m.typedTicketSha256===a.typedTicketSha256&&m.i.priorUnregisteredAttemptRunId===old.run&&m.i.osCommit===a.outer.failedOsCommit&&m.claimed!==a.claimed&&m.i.registrationRef!==a.i.registrationRef,'SUCCESSOR_OLD_BINDING');
 const pin={oldRun:old.run,failedRun:a.outer.failedRun,manifest:a.outer.failedManifest,claimed:m.claimed,typedTicket:m.typedTicketSha256,hostKeySha256:m.hostKeySha256,hostPublicKey:m.envelope.hostAttestation.hostPublicKey,intentExpiresAt:m.i.expiresAt};
 return {pin,arm};
}
// The exact writer observation schema and approved intent constrain holder/ref
// to 256 ASCII bytes each. This is a byte bound, not a fabricated journal.
export function successorBundleBound(oldManifest,oldArm,records){
 const maxJournalBytes=978;
 const b64len=n=>4*Math.ceil(n/3);
 const n=Buffer.byteLength(JSON.stringify({oldManifest:'A'.repeat(b64len(oldManifest.length)),oldArm:'A'.repeat(b64len(oldArm.length)),predecessor:'A'.repeat(b64len(records.predecessor.length)),run:'A'.repeat(b64len(records.run.length)),intent:'A'.repeat(b64len(records.intent.length)),ready:'A'.repeat(b64len(records.ready.length)),journal:'A'.repeat(b64len(maxJournalBytes))}));
 const gzipBound=n+(n>>>12)+(n>>>14)+(n>>>25)+64;
 // Existing encrypted payload adds bounded fixed keys, time, signatures,
 // challenge, sender and IV. Nested base64 expansion leaves this margin.
 const proofBound=b64len(gzipBound)+1000;
 const encryptedEnvelopeBound=b64len(proofBound)+1000;
 const wireBound=b64len(encryptedEnvelopeBound)+1000;
 need(gzipBound<=8192&&wireBound<=30000,'SUCCESSOR_PRECLAIM_SIZE');
 return Object.freeze({maxJournalBytes,gzipBound,wireBound});
}
function checkedOld(a,oldManifest,oldArm,records){
 const {pin,arm}=historical(a,oldManifest,oldArm);
 const proof=verifyOriginalClaimRecords(pin,arm,records);
 need(proof.predecessorSha===a.outer.oldClaimSha256&&proof.readySha===a.outer.oldReadySha256,'SUCCESSOR_ORIGINAL_PROOF_PIN');
 return proof;
}
function check(a,arm,now){
 const c=arm.challenge;
 need(exact(arm,['challenge','armedAt'])&&exact(c,['schema','runId','attempt','intentSha256','hostKeySha256','nonce','recipientPublicKey','expiresAt'])&&c.schema==='preopen-writer-handoff-challenge-v1'&&c.runId===a.runId&&c.attempt===1&&c.intentSha256===a.manifest&&c.hostKeySha256===a.hostKeySha256&&/^[a-f0-9]{64}$/.test(c.nonce)&&createPublicKey({format:'der',type:'spki',key:b64(c.recipientPublicKey)}).asymmetricKeyType==='x25519'&&Number.isSafeInteger(arm.armedAt)&&arm.armedAt<=now&&now-arm.armedAt<55000&&Date.parse(c.expiresAt)===arm.armedAt+175000&&Date.parse(a.i.expiresAt)-now>=120000,'SUCCESSOR_ARM');
}
const proof=(a,arm,kind,blob)=>enc({schema:'preopen-consumed-successor-claim-v1',kind,outer:a.manifest,run:a.runId,slot:a.slotSha256,predecessor:a.outer.oldClaimSha256,ready:a.outer.oldReadySha256,arm:sha(enc(arm)),blob:sha(blob)});
function keep(root,name,bytes){
 const fd=fs.openSync(path.join(root,name),'wx',0o600);
 try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 const dir=fs.openSync(root,'r');try{fs.fsyncSync(dir)}finally{fs.closeSync(dir)}
}
const rootCheck=root=>{const s=fs.lstatSync(root);need(s.isDirectory()&&fs.realpathSync(root)===root&&s.uid===process.getuid()&&(s.mode&0o077)===0,'SUCCESSOR_STORE')};
const readSmall=(root,name,max)=>{const p=path.join(root,name),fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);try{const s=fs.fstatSync(fd);need(s.isFile()&&s.uid===process.getuid()&&(s.mode&0o777)===0o600&&s.nlink===1&&s.size>0&&s.size<=max,'SUCCESSOR_STORE_FILE');const b=fs.readFileSync(fd),t=fs.fstatSync(fd);need(b.length===s.size&&t.mtimeMs===s.mtimeMs&&t.ctimeMs===s.ctimeMs,'SUCCESSOR_STORE_DRIFT');return b}finally{fs.closeSync(fd)}};
export function successorHost(mode,root,key,a,arm,oldManifest,oldArm,journal,now=Date.now()){
 check(a,arm,now);rootCheck(root);
 const pub=createPublicKey(key).export({format:'der',type:'spki'}).toString('base64');
 need(hostKeySha256(pub)===a.hostKeySha256,'SUCCESSOR_KEY');
 const historicalInput=historical(a,oldManifest,oldArm);
 const {records}=readOriginalClaimEnvelope(root,historicalInput.pin,historicalInput.arm);
 checkedOld(a,oldManifest,oldArm,records);
 const size=successorBundleBound(oldManifest,oldArm,records);
 const name='successor-predecessor-'+old.run;
 const claim=sign(null,proof(a,arm,'claim',Buffer.alloc(0)),key);
 if(mode==='claim'){
  // This separate durable slot is permanent for the consumed predecessor.
  keep(root,name,claim);keep(root,'successor-run-'+a.runId,claim);keep(root,'successor-intent-'+a.claimed,claim);
  const claimedAt=Date.now();check(a,arm,claimedAt);
  const ready=sign(null,proof(a,arm,'durable',enc(claimedAt)),key).toString('base64');
  keep(root,name+'-ready',enc({claimedAt,ready}));
  return 'SUCCESSOR_CLAIM_DURABLE';
 }
 need(mode==='seal'&&[name,'successor-run-'+a.runId,'successor-intent-'+a.claimed].every(n=>readSmall(root,n,64).equals(claim)),'SUCCESSOR_CLAIM');
 const {claimedAt,ready}=JSON.parse(readSmall(root,name+'-ready',1024));
 need(verify(null,proof(a,arm,'durable',enc(claimedAt)),createPublicKey(key),b64(ready)),'SUCCESSOR_DURABLE');
 // No old raw signatures are published: they are contained only inside the
 // existing authenticated encrypted writer handoff, gzip bounded on both sides.
 need(Buffer.isBuffer(journal)&&journal.length>0&&journal.length<=size.maxJournalBytes,'SUCCESSOR_JOURNAL');
 normalizeWriterJournal(journal,{worldId:a.i.worldId,holderId:a.i.holderId,registrationRef:a.i.registrationRef});
 const bundle=enc({oldManifest:oldManifest.toString('base64'),oldArm:oldArm.toString('base64'),predecessor:records.predecessor.toString('base64'),run:records.run.toString('base64'),intent:records.intent.toString('base64'),ready:records.ready.toString('base64'),journal:journal.toString('base64')});
 need(bundle.length<=40000,'SUCCESSOR_BUNDLE');
 const zipped=gzipSync(bundle);need(zipped.length<=8192,'SUCCESSOR_BUNDLE');
 keep(root,name+'-spent',claim);
 const raw=sealWriterHandoff(arm.challenge,zipped,new Date(now).toISOString(),key,now);
 return JSON.stringify({claimedAt,ready,claim:claim.toString('base64'),signature:sign(null,proof(a,arm,'sealed',raw),key).toString('base64'),ciphertext:raw.toString('base64')});
}
export function successorObserve(a,arm,wire,recipientPrivateKey,consumed,now=Date.now()){
 check(a,arm,now);const b=JSON.parse(wire);
 need(Buffer.isBuffer(wire)&&exact(b,['claimedAt','ready','claim','signature','ciphertext'])&&enc(b).equals(wire)&&Number.isSafeInteger(b.claimedAt)&&b.claimedAt>=arm.armedAt&&b.claimedAt<=now,'SUCCESSOR_WIRE');
 const pub=a.envelope.hostAttestation.hostPublicKey,key=createPublicKey({format:'der',type:'spki',key:b64(pub)}),raw=b64(b.ciphertext);
 need(verify(null,proof(a,arm,'claim',Buffer.alloc(0)),key,b64(b.claim))&&verify(null,proof(a,arm,'durable',enc(b.claimedAt)),key,b64(b.ready))&&verify(null,proof(a,arm,'sealed',raw),key,b64(b.signature)),'SUCCESSOR_SIGNATURE');
 const o=openWriterHandoff(raw,arm.challenge,recipientPrivateKey,pub,consumed,now);
 const input=gunzipSync(o.journal,{maxOutputLength:40000}),p=JSON.parse(input);
 need(exact(p,['oldManifest','oldArm','predecessor','run','intent','ready','journal'])&&enc(p).equals(input),'SUCCESSOR_BUNDLE');
 checkedOld(a,b64(p.oldManifest),b64(p.oldArm),{predecessor:b64(p.predecessor),run:b64(p.run),intent:b64(p.intent),ready:b64(p.ready),spentAbsent:true});
 const journal=b64(p.journal);need(journal.length>0&&journal.length<=8192,'SUCCESSOR_JOURNAL');
 return Object.freeze({observation:Object.freeze({...o,journal}),claimedAt:b.claimedAt});
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 try{const [, ,mode,newArmPath,newManifestPath,approved,runId,oldManifestPath,oldArmPath]=process.argv;
 const a=successorParse(fs.readFileSync(newManifestPath,'utf8'),approved,runId);
 const arm=JSON.parse(fs.readFileSync(newArmPath,'utf8'));
 const key=createPrivateKey(fs.readFileSync(process.env.PREOPEN_HOST_KEY_FILE));
 process.stdout.write(successorHost(mode,'/var/lib/econmind/preopen-recovery-claims',key,a,arm,readSmall(path.dirname(oldManifestPath),path.basename(oldManifestPath),20000),readSmall(path.dirname(oldArmPath),path.basename(oldArmPath),1024),mode==='seal'?fs.readFileSync(0):null));
 }catch{console.error('SUCCESSOR_HOST_HOLD');process.exitCode=1}
}
