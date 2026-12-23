import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {purpose,sourceSha,bridgeSha,validatePreopenManifest,renderPreopenInstall,worldGet} from "./season1-native-preopen-release.mjs";
const now=Date.now(),hex="a".repeat(64),commit="b".repeat(40);
const fixture=()=>({schemaVersion:"season1-native-preopen-install-v1",purpose,osCommit:commit,worldCommit:commit,world260Head:commit,world269Head:commit,
 sourceNativeRunId:"123",admissionNativeRunId:"456",financeNativeRunId:"789",sourceAuthorizationSha256:hex,admissionManifestSha256:hex,financeManifestSha256:hex,
 admissionRef:"ADMISSION_"+"A".repeat(64),capacityDigest:hex,sourceSqlSha256:sourceSha,bridgeSqlSha256:bridgeSha,planSha256:hex,protection:hex,expiresAt:new Date(now+300000).toISOString()});
test("exact source and prior native finance manifest required",()=>{
 const m=fixture();assert.deepEqual(validatePreopenManifest(m,now),m);
 for(const bad of [{...m,financeNativeRunId:"0"},{...m,bridgeSqlSha256:hex},{...m,admissionRef:"bad"},{...m,extra:1},{...m,expiresAt:new Date(now+7200000).toISOString()}])assert.throws(()=>validatePreopenManifest(bad,now),/NATIVE_PREOPEN_MANIFEST/);
});
test("actual exact original source plus bridge before temporary role revoke",()=>{
 const base=readFileSync(process.env.PREOPEN_BASE_SQL,"utf8"),bridge=readFileSync(process.env.PREOPEN_BRIDGE_SQL,"utf8"),m=fixture();
 const result=renderPreopenInstall(base,bridge,m);
 const first=result.indexOf("NATIVE_PREOPEN_ACTUAL_BASELINE_REQUIRED"),role=result.indexOf("create role world_v2_preopen_bootstrap");
 assert.ok(first>=0&&first<role);
 const bridgeAt=result.indexOf(bridge),revoke=result.indexOf("reset role;\nrevoke create on schema world_v2 from world_v2_preopen_owner;");
 assert.ok(bridgeAt>=0&&bridgeAt<revoke&&result.indexOf("NATIVE_PREOPEN_UNEXPECTED_AUTHORITY")<revoke);
 assert.equal(result.split(bridge).length,2);
 assert.equal([...result.matchAll(/^commit;$/gmu)].length,1);
 assert.equal([...result.matchAll(/^BEGIN ISOLATION LEVEL READ COMMITTED;$/gmu)].length,1);
 const a=result.indexOf('set local role world_v2_admission_owner;');
 const f=result.indexOf('set local role world_v2_finance_budget_source_owner;');
 const ad=result.indexOf('NATIVE_PREOPEN_ACTIVE_ADMISSION_REQUIRED'),fin=result.indexOf('NATIVE_PREOPEN_EXACT_FINANCE_REQUIRED');
 assert.ok(a<ad&&ad<result.indexOf('reset role;',a)&&f<fin&&fin<result.indexOf('reset role;',f));
 assert.ok(!result.slice(0,a).includes('FROM world_v2.runtime_admission_publication_permit p'));
 const admissionGuard=result.slice(a,result.indexOf('reset role;',a));
 assert.ok(admissionGuard.includes('a.admitted_at_real>=p.valid_from AND a.admitted_at_real<p.valid_until'));
 assert.ok(admissionGuard.includes('NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation v WHERE v.authorization_id=p.authorization_id)'));
 assert.ok(!admissionGuard.includes('p.valid_until>clock_timestamp()'));
 assert.ok(!admissionGuard.includes('p.valid_from<=clock_timestamp()'));
 assert.ok(!result.slice(0,f).includes('FROM world_v2.finance_budget_capacity_original c WHERE c.world_id'));
 assert.throws(()=>renderPreopenInstall(base+"\n-- changed",bridge,m),/NATIVE_PREOPEN_SOURCE_BYTES/);
 assert.throws(()=>renderPreopenInstall(base,bridge+"\n-- changed",m),/NATIVE_PREOPEN_SOURCE_BYTES/);
});

const w="/repos/samuelq800/econmind-os-world-simulation";
const ok={ok:true,status:200,json:async()=>({verified:true})};
const blocked=(status=403,headers={})=>({ok:false,status,headers:{get:k=>headers[k]??null}});
test("existing token sends only exact fixed public World GET routes",async()=>{
 const routes=[w+"/branches/main",w+"/pulls/260",w+"/pulls/263",w+"/pulls/269",w+"/compare/"+"a".repeat(40)+"..."+"b".repeat(40)];
 for(const route of routes){assert.deepEqual(await worldGet(route,"fixture-token",async(url,o)=>{assert.equal(url,"https://api.github.com"+route);assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert.equal(o.headers.Authorization,"Bearer fixture-token");assert.equal(o.body,undefined);return ok}),{verified:true});}
});
test("route and token invalid requests fail before networking",async()=>{let calls=0;const request=async()=>{calls++;return ok;};for(const route of [w+"/pulls/1",w+"/branches/dev",w+"/pulls/260?x=1",w+"/compare/abc...def","/repos/other/repo/pulls/260"])await assert.rejects(worldGet(route,"x",request),/WORLD_ROUTE/);for(const token of ["","with space",null])await assert.rejects(worldGet(w+"/pulls/260",token,request),/WORLD_TOKEN/);assert.equal(calls,0);});
test("temporary 403 bounded retries preserve same route and token",async()=>{let calls=0;const pauses=[];assert.deepEqual(await worldGet(w+"/pulls/269","x",async(url,opts)=>{assert.equal(url,"https://api.github.com"+w+"/pulls/269");assert.equal(opts.headers.Authorization,"Bearer x");return ++calls===4?ok:blocked();},async ms=>pauses.push(ms)),{verified:true});assert.equal(calls,4);assert.deepEqual(pauses,[250,500,1000]);});
test("quota exhausted, long Retry-After and unexpected errors fail closed",async()=>{for(const result of [blocked(403,{"x-ratelimit-remaining":"0"}),blocked(403,{"retry-after":"10"}),blocked(500)]){let calls=0;await assert.rejects(worldGet(w+"/branches/main","x",async()=>{calls++;return result},async()=>assert.fail("must not pause")),/NATIVE_PREOPEN_WORLD_EVIDENCE_/);assert.equal(calls,1);}});
test("repeated 403 stops after four attempts",async()=>{let calls=0;await assert.rejects(worldGet(w+"/pulls/260","x",async()=>{calls++;return blocked()},async()=>{}),/NATIVE_PREOPEN_WORLD_EVIDENCE_403/);assert.equal(calls,4);});
test("short provider retry hint honored",async()=>{let calls=0;const pauses=[];await worldGet(w+"/pulls/263","x",async()=>++calls===1?blocked(403,{"retry-after":"1"}):ok,async ms=>pauses.push(ms));assert.deepEqual(pauses,[1000]);});
