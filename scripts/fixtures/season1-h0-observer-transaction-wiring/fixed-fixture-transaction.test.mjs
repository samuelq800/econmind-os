import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {describeCandidate,evidenceBytes,verifyCandidate} from '../season1-h0-observer-transaction-contract/contract.mjs';
import {runDisposableObserverTransaction} from './fixed-fixture-transaction.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const template=readFileSync(process.argv[2]), now=Date.parse('2026-12-10T16:00:00Z');
const iso=diff=>new Date(now+diff).toISOString();
const tx=generateKeyPairSync('ed25519'), au=generateKeyPairSync('ed25519');
const pem=k=>k.publicKey.export({type:'spki',format:'pem'});
const orig={worldMerge:'c809a0e2b5ddb54ac577faada9c19f729e4e6a53',sourceScopeSha256:hash('scope'),
 approvedRunSha256:hash('run'),originalManifestSha256:hash('old-manifest'),nativeApprovalSha256:hash('native-review'),
 targetSha256:hash('target'),observerBindingSha256:hash('observer-binding'),installTicketId:'f66c5081-3366-4aaa-96e7-70c7880440d4',
 registrarOid:71,expiresAt:iso(60_000)};
orig.programSha256=hash(template.toString('utf8').replace(/@([A-Z_]+)@/gu,(_,k)=>String({
 REGISTRAR_OID:orig.registrarOid,TARGET:orig.targetSha256,OBSERVER_BINDING:orig.observerBindingSha256,EXPIRES_AT:orig.expiresAt}[k])));
const policy={transactionPublicKey:pem(tx),auditPublicKey:pem(au),targetSha256:orig.targetSha256,
 auditPolicySha256:hash('audit-policy'),transportBindingSha256:hash('pinned-transport'),
 secretProviderBindingSha256:hash('installer-provider'),readerProviderBindingSha256:hash('independent-reader-vault')};
const args={now,template,verifiedOriginal:orig,policy};
const manifest=describeCandidate(args);
const envelope=(kind,payload,keys)=>({payload,signature:sign(null,evidenceBytes(kind,payload),keys.privateKey).toString('base64url')});
const signedAction=envelope('action',manifest,tx), audit={
 action:manifest.action,targetSha256:orig.targetSha256,auditPolicySha256:policy.auditPolicySha256,
 transportBindingSha256:policy.transportBindingSha256,actionManifestSha256:hash(evidenceBytes('action',manifest)),
 evidenceSha256:hash('synthetic local evidence not suitable for deployment'),observedAt:iso(-1000),validUntil:iso(120000),
 verifiedLayers:['protected-runner','postgres-core','managed-pooler','provider-observability','nested-ddl-audit'],
 parameterAndErrorLogging:'NO_SECRET_RECORDED'};
const signedAudit=envelope('audit',audit,au);
const input={...args,signedAction,signedAudit};
assert.deepEqual(verifyCandidate(input),{status:'CONTRACT_VERIFIED_NOT_EXECUTABLE',actionManifestSha256:audit.actionManifestSha256});
const good = {
  marker:"isolated-only", log_parameter_max_length:"0", log_parameter_max_length_on_error:"0",
  login:"postgres",effective:"postgres",role:"none",db:"postgres",tcp:true,
  oid:String(orig.registrarOid),target:orig.targetSha256,
};
const {now:_unused,...executionInput}=input;
assert.equal(_unused,now);
const syntheticVerifier="SCRAM-SHA-256$4096:"+"A".repeat(22)+"==$"+"A".repeat(43)+"=:"+"A".repeat(43)+"=";
function harness(change={}) {
  const ordered=[],queries=[];
  let opens=0;
  let clock=now;
  const client={ async query(sql,values){
    queries.push([sql,values]);
    if(sql.startsWith("select current_setting(")){ordered.push("probe");return {rows:[{...good,...change.state}]};}
    if(sql.includes("\nbegin;") && sql.includes("create function pg_temp.activate_observer")){ordered.push("front");if(change.frontFails) throw Error("unsanitized driver details");}
    else if(sql.startsWith("select pg_temp.activate_observer")){
      ordered.push("bind");if(change.bindFails)throw Error("unsanitized driver details "+syntheticVerifier);
    } else if(sql==="commit"){
      ordered.push("commit");if(change.commitLost)throw Error("lost acknowledgement");
    } else if(sql==="rollback") ordered.push("rollback");
    else if(sql.startsWith("drop function ")) ordered.push("tail");
    else throw Error("unexpected SQL");
    return {rows:[]};
  },async end(){ordered.push("end");}};
  const fixture={
    mode:"ONLY_DISPOSABLE_SCRAM_FIXTURE",registration:{transportBindingSha256:policy.transportBindingSha256,
      secretProviderBindingSha256:policy.secretProviderBindingSha256},
    now:()=>clock,
    async open(){assert.equal(++opens,1);ordered.push("open");return client;},
    async consumeOnce(record){
      ordered.push("consume");
      if(change.ambiguousClaim)throw Error("ledger lost");
      if(change.expiresDuringClaim)clock=now+60_001;
      return {...record,state:"CONSUMED_NOW",...change.claim};
    },
    async takeFixtureVerifier(scope){
      assert.equal(scope.bindingSha256,policy.secretProviderBindingSha256);
      assert.equal(scope.actionManifestSha256,audit.actionManifestSha256);
      ordered.push("secret");
      if(change.expiresDuringSecret)clock=now+60_001;
      return {mode:"SYNTHETIC_DISPOSABLE",bindingSha256:scope.bindingSha256,verifier:syntheticVerifier,...change.credential};
    },
  };
  return {fixture,ordered,queries};
}
const positive=harness();
const success=await runDisposableObserverTransaction(executionInput,positive.fixture);
assert.deepEqual(success,{status:"FIXTURE_SUBMITTED_AWAIT_READBACK",actionManifestSha256:audit.actionManifestSha256});
assert.deepEqual(positive.ordered,["open","probe","consume","front","secret","bind","tail","commit","end"]);
assert.equal(positive.queries[2][0],"select pg_temp.activate_observer($1::text)");
assert.deepEqual(positive.queries[2][1],[syntheticVerifier]);
assert(positive.queries.every(([sql])=>!sql.includes(syntheticVerifier)));
for(const inputPatch of [{policy:null},{signedAudit:null},{signedAction:null},{sql:"select arbitrary"}]){
  const h=harness();await assert.rejects(runDisposableObserverTransaction({...executionInput,...inputPatch},h.fixture));
  assert.deepEqual(h.ordered,[]);
}
for(const change of [{state:{marker:"live"}},{state:{target:hash("other")}},
  {state:{oid:"751"}},{state:{log_parameter_max_length_on_error:"-1"}}]){
  const h=harness(change);await assert.rejects(runDisposableObserverTransaction(executionInput,h.fixture));
  assert.deepEqual(h.ordered,["open","probe","end"]);
}
const noRegistration=harness();
await assert.rejects(runDisposableObserverTransaction(executionInput,{...noRegistration.fixture,registration:null}));
assert.deepEqual(noRegistration.ordered,[]);
for(const change of [{claim:{installTicketId:"other"}},{claim:{state:"ALREADY_CONSUMED"}},
  {ambiguousClaim:true},{expiresDuringClaim:true},{frontFails:true},
  {expiresDuringSecret:true},{credential:{mode:"PRODUCTION"}},{bindFails:true},{commitLost:true}]){
  const h=harness(change);const result=await runDisposableObserverTransaction(executionInput,h.fixture);
  assert.deepEqual(result,{status:"OUTCOME_UNKNOWN_READ_ONLY_RECONCILE",actionManifestSha256:audit.actionManifestSha256});
  assert.equal(h.ordered.filter(step=>step==="consume").length,1);
  assert.equal(h.ordered.at(-1),"end");
  if(change.claim||change.ambiguousClaim||change.expiresDuringClaim||change.frontFails)assert(!h.ordered.includes("secret"));
  if(change.expiresDuringSecret||change.credential)assert(!h.ordered.includes("bind"));
  if(change.commitLost)assert.equal(h.ordered.filter(x=>x==="commit").length,1);
}
console.log("PASS: one fixed connection transaction, separately bound synthetic verifier, 18 fail-closed paths, no retry.");
