import { createHash, createPublicKey, createPrivateKey, generateKeyPairSync, randomBytes,
  diffieHellman, hkdfSync, createCipheriv, createDecipheriv, sign, verify } from "node:crypto";

// Pure cryptographic transport. Native protected-run identity, approved host
// key provenance, actual root journal acquisition and database checks belong
// to the separate authenticated caller. No SQL or network or authority here.
const HEX=/^[a-f0-9]{64}$/;
const R=/^[1-9][0-9]{0,15}$/;
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const fail=reason=>{throw Error("PREOPEN_HANDOFF_"+reason)};
const digest=x=>createHash("sha256").update(x).digest("hex");
const json=x=>Buffer.from(JSON.stringify(x),"utf8");
const hex=x=>typeof x==="string"&&HEX.test(x)&&!/^0+$/.test(x);
const run=x=>typeof x==="string"&&R.test(x)&&Number.isSafeInteger(Number(x));
const b64=x=>Buffer.from(x).toString("base64");
function decode(x,max,exact){
  if(typeof x!=="string"||x.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(x))fail("BASE64");
  const bytes=Buffer.from(x,"base64");
  if(bytes.length===0||bytes.length>max||b64(bytes)!==x||(exact!==undefined&&bytes.length!==exact))fail("BASE64");
  return bytes;
}
function time(x){
  if(typeof x!=="string"||!ISO.test(x))fail("TIME");
  const t=Date.parse(x);
  if(!Number.isFinite(t)||new Date(t).toISOString()!==x)fail("TIME");
  return t;
}
function exact(x,keys){
  if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).join(",")!==keys.join(","))fail("FIELDS");
}
function parse(raw,max){
  if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>max)fail("SIZE");
  let x;
  try{x=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw))}catch{fail("JSON")}
  if(!json(x).equals(raw))fail("CANONICAL");
  return x;
}
function pub(key,type){
  const k=createPublicKey({key:decode(key,128),type:"spki",format:"der"});
  if(k.asymmetricKeyType!==type||b64(k.export({type:"spki",format:"der"}))!==key)fail("PUBLIC_KEY");
  return k;
}
function priv(key,type){
  const k=key?.type==="private"?key:createPrivateKey(key);
  if(k.asymmetricKeyType!==type)fail("PRIVATE_KEY");
  return k;
}
const publicB64=k=>b64(k.export({type:"spki",format:"der"}));
export const hostKeySha256 = key => digest(pub(key,"ed25519").export({type:"spki",format:"der"}));
const challengeFields=["schema","runId","attempt","intentSha256","hostKeySha256","nonce","recipientPublicKey","expiresAt"];
function checkChallenge(c,now){
  exact(c,challengeFields);
  if(c.schema!=="preopen-writer-handoff-challenge-v1"||!run(c.runId)||c.attempt!==1||
      !hex(c.intentSha256)||!hex(c.hostKeySha256)||!hex(c.nonce))fail("CHALLENGE");
  if(!Number.isSafeInteger(now)||time(c.expiresAt)<=now||time(c.expiresAt)-now>180000)fail("EXPIRY");
  return pub(c.recipientPublicKey,"x25519");
}
export function createHandoffChallenge({runId,intentSha256,hostKeySha256,expiresAt},now=Date.now()){
  const {publicKey,privateKey}=generateKeyPairSync("x25519");
  const challenge=Object.freeze({schema:"preopen-writer-handoff-challenge-v1",runId,attempt:1,
    intentSha256,hostKeySha256,nonce:randomBytes(32).toString("hex"),recipientPublicKey:publicB64(publicKey),expiresAt});
  checkChallenge(challenge,now);
  return Object.freeze({challenge,recipientPrivateKey:privateKey,challengeSha256:digest(json(challenge))});
}
function derive(privateKey,publicKey,challengeSha){
  return Buffer.from(hkdfSync("sha256",diffieHellman({privateKey,publicKey}),
    Buffer.from(challengeSha,"hex"),Buffer.from("econmind-preopen-writer-handoff-v1"),32));
}
function header(c,senderPublicKey,iv){
  return {schema:"preopen-writer-handoff-envelope-v1",runId:c.runId,attempt:c.attempt,
    intentSha256:c.intentSha256,challengeSha256:digest(json(c)),senderPublicKey,iv};
}
export function sealWriterHandoff(challenge,journal,observedAt,hostPrivateKey,now=Date.now()){
  const recipient=checkChallenge(challenge,now),host=priv(hostPrivateKey,"ed25519");
  if(hostKeySha256(publicB64(createPublicKey(host)))!==challenge.hostKeySha256)fail("HOST_KEY");
  if(!Buffer.isBuffer(journal)||journal.length<1||journal.length>8192||
     time(observedAt)>now||now-time(observedAt)>90000)fail("OBSERVATION");
  const payload={schema:"preopen-writer-handoff-payload-v1",runId:challenge.runId,attempt:1,
    intentSha256:challenge.intentSha256,challengeSha256:digest(json(challenge)),observedAt,journal:b64(journal)};
  const proof={payload,signature:b64(sign(null,json(payload),host))};
  const sender=generateKeyPairSync("x25519"),iv=randomBytes(12);
  const h=header(challenge,publicB64(sender.publicKey),b64(iv));
  const key=derive(sender.privateKey,recipient,h.challengeSha256);
  try{
    const enc=createCipheriv("aes-256-gcm",key,iv);
    enc.setAAD(json(h));
    const ciphertext=Buffer.concat([enc.update(json(proof)),enc.final()]);
    return json({...h,ciphertext:b64(ciphertext),tag:b64(enc.getAuthTag())});
  }finally{key.fill(0)}
}
export function openWriterHandoff(raw,challenge,recipientPrivateKey,approvedHostPublicKey,consumed,now=Date.now()){
  const recipient=checkChallenge(challenge,now),decryptKey=priv(recipientPrivateKey,"x25519");
  if(publicB64(createPublicKey(decryptKey))!==publicB64(recipient))fail("RECIPIENT");
  const host=pub(approvedHostPublicKey,"ed25519");
  if(hostKeySha256(approvedHostPublicKey)!==challenge.hostKeySha256)fail("HOST_KEY");
  if(!(consumed instanceof Set))fail("CONSUMED_SET");
  const x=parse(raw,20000);
  exact(x,["schema","runId","attempt","intentSha256","challengeSha256","senderPublicKey","iv","ciphertext","tag"]);
  const h=header(challenge,x.senderPublicKey,x.iv);
  if(!json(h).equals(json(Object.fromEntries(Object.keys(h).map(k=>[k,x[k]])))))fail("ENVELOPE_BINDING");
  if(consumed.has(h.challengeSha256))fail("REPLAY");
  const sender=pub(x.senderPublicKey,"x25519"),key=derive(decryptKey,sender,h.challengeSha256);
  let plain;
  try{
    const dec=createDecipheriv("aes-256-gcm",key,decode(x.iv,12,12));
    dec.setAAD(json(h));dec.setAuthTag(decode(x.tag,16,16));
    plain=Buffer.concat([dec.update(decode(x.ciphertext,13000)),dec.final()]);
  }catch{fail("AUTHENTICATION")}finally{key.fill(0)}
  const proof=parse(plain,13000);exact(proof,["payload","signature"]);
  const p=proof.payload;
  exact(p,["schema","runId","attempt","intentSha256","challengeSha256","observedAt","journal"]);
  if(p.schema!=="preopen-writer-handoff-payload-v1"||p.runId!==challenge.runId||p.attempt!==1||
      p.intentSha256!==challenge.intentSha256||p.challengeSha256!==h.challengeSha256||
      time(p.observedAt)>now||now-time(p.observedAt)>90000)fail("PAYLOAD_BINDING");
  if(!verify(null,json(p),host,decode(proof.signature,64,64)))fail("SIGNATURE");
  const journal=decode(p.journal,8192);
  consumed.add(h.challengeSha256);
  return Object.freeze({classification:"ENCRYPTED_SIGNED_HANDOFF_ONLY",journal,observedAt:p.observedAt,
    challengeSha256:h.challengeSha256,hostKeySha256:challenge.hostKeySha256,intentSha256:challenge.intentSha256,
    nativeApprovalVerified:false,hostProvenanceVerified:false,canIssue:false,canRegister:false,canStart:false});
}
