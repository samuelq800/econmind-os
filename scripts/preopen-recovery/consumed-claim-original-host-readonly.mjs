// Read-only source candidate. Does not grant a host claim or write a file.
// The protected caller must independently authenticate original manifest/arm,
// immutable native run and all configured trust pins.
import fs from 'node:fs';
import path from 'node:path';
import { createPublicKey, verify, createHash } from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=x=>{if(!x)throw Error('SUCCESSOR_ORIGINAL_CLAIM_HOLD')};
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join('|')===[...keys].sort().join('|');
const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const isId=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x);
const encode=x=>Buffer.from(JSON.stringify(x));
const b64=x=>{need(typeof x==='string');const b=Buffer.from(x,'base64');need(b.toString('base64')===x);return b};
export function verifyOriginalClaimRecords(pin,arm,records) {
 need(exact(pin,['oldRun','failedRun','manifest','claimed','typedTicket','hostKeySha256','hostPublicKey','intentExpiresAt'])&&isId(pin.oldRun)&&isId(pin.failedRun)&&pin.oldRun!==pin.failedRun&&[pin.manifest,pin.claimed,pin.typedTicket,pin.hostKeySha256].every(isHash));
 need(exact(arm,['challenge','armedAt'])&&Number.isSafeInteger(arm.armedAt));
 const c=arm.challenge;
 need(exact(c,['schema','runId','attempt','intentSha256','hostKeySha256','nonce','recipientPublicKey','expiresAt'])&&c.schema==='preopen-writer-handoff-challenge-v1'&&c.runId===pin.failedRun&&c.attempt===1&&c.intentSha256===pin.manifest&&c.hostKeySha256===pin.hostKeySha256&&isHash(c.nonce)&&Date.parse(c.expiresAt)===arm.armedAt+175000);
 const recipient=createPublicKey({format:'der',type:'spki',key:b64(c.recipientPublicKey)});
 need(recipient.asymmetricKeyType==='x25519');
 const der=b64(pin.hostPublicKey),key=createPublicKey({format:'der',type:'spki',key:der});
 need(key.asymmetricKeyType==='ed25519'&&sha(der)===pin.hostKeySha256);
 need(exact(records,['predecessor','run','intent','ready','spentAbsent'])&&records.spentAbsent===true);
 need(['predecessor','run','intent','ready'].every(x=>Buffer.isBuffer(records[x]))&&records.predecessor.length===64&&records.run.equals(records.predecessor)&&records.intent.equals(records.predecessor)&&records.ready.length<=1024);
 const ready=JSON.parse(records.ready.toString('utf8'));
 need(exact(ready,['claimedAt','ready'])&&encode(ready).equals(records.ready)&&Number.isSafeInteger(ready.claimedAt)&&ready.claimedAt>=arm.armedAt&&ready.claimedAt-arm.armedAt<55000&&Date.parse(pin.intentExpiresAt)-ready.claimedAt>=120000);
 const proof=(kind,blob)=>encode({schema:'preopen-recovery-claim-v1',kind,manifest:pin.manifest,run:pin.failedRun,predecessor:pin.typedTicket,arm:sha(encode(arm)),blob:sha(blob)});
 need(verify(null,proof('claim',Buffer.alloc(0)),key,records.predecessor)&&verify(null,proof('durable',encode(ready.claimedAt)),key,b64(ready.ready)));
 return Object.freeze({classification:'ORIGINAL_CLAIM_SIGNATURE_REVIEW_ONLY',predecessorSha:sha(records.predecessor),runSha:sha(records.run),intentSha:sha(records.intent),readySha:sha(records.ready),claimedAt:ready.claimedAt,canClaim:false,canIssue:false,canRegister:false,canStart:false});
}
export function readOriginalClaimEnvelope(root,pin,arm) {
 need(typeof process.getuid==='function'&&typeof root==='string'&&path.isAbsolute(root)&&fs.realpathSync(root)===root&&isId(pin.oldRun)&&isId(pin.failedRun)&&isHash(pin.claimed));
 const d=fs.lstatSync(root), uid=process.getuid(); need(d.isDirectory()&&d.uid===uid&&(d.mode&0o077)===0);
 const name='predecessor-'+pin.oldRun;
 const read=(n,max)=>{
  const p=path.join(root,n), fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try {
   const a=fs.fstatSync(fd), l=fs.lstatSync(p);
   need(a.isFile()&&a.uid===uid&&(a.mode&0o777)===0o600&&a.nlink===1&&a.size>0&&a.size<=max&&a.dev===l.dev&&a.ino===l.ino);
   const b=fs.readFileSync(fd),z=fs.fstatSync(fd);
   need(b.length===a.size&&z.size===a.size&&z.mtimeMs===a.mtimeMs&&z.ctimeMs===a.ctimeMs);
   return b;
  }finally{fs.closeSync(fd)}
 };
 // Existence of a spent marker (including symlink or inaccessible path) HOLD.
 const noSpent=()=>{try{fs.lstatSync(path.join(root,name+'-spent'));return false}catch(e){return e?.code==='ENOENT'}};
 need(noSpent());
 const records={predecessor:read(name,64),run:read('run-'+pin.failedRun,64),intent:read('intent-'+pin.claimed,64),ready:read(name+'-ready',1024),spentAbsent:true};
 const checked=verifyOriginalClaimRecords(pin,arm,records);
 need(noSpent());return Object.freeze({records,checked});
}

export function readOriginalClaimRecords(root,pin,arm){return readOriginalClaimEnvelope(root,pin,arm).checked}
