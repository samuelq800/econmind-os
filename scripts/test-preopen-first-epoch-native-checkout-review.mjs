import test from 'node:test';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {mkdtempSync,realpathSync,mkdirSync,writeFileSync,unlinkSync,symlinkSync,rmSync} from 'node:fs';import path from 'node:path';import os from 'node:os';
import {measureFirstEpochNativeCheckouts,isMeasuredFirstEpochNativeCheckout} from './preopen-first-epoch-native-checkout-review.mjs';
import {sealMeasuredAuthenticatedFirstEpochContext} from './preopen-first-epoch-protected-readonly-http.mjs';
const git=(p,...args)=>execFileSync('git',['-C',p,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
function repo(p,text){mkdirSync(p,{recursive:true});git(p,'init','--quiet');git(p,'config','user.name','Fixture');git(p,'config','user.email','fixture@example.invalid');writeFileSync(path.join(p,'source.txt'),text);git(p,'add','source.txt');git(p,'commit','--quiet','-m','fixture');return git(p,'rev-parse','HEAD');}
test('real git checkouts measured and forged, dirty, wrong head and symlink rejected without network',()=>{
 const base=realpathSync(mkdtempSync(path.join(os.tmpdir(),'first-epoch-checkout-review-')));
 try{
  const osRoot=path.join(base,'os-checkout'),runnerTemp=path.join(base,'runner-temp'),worldRoot=path.join(runnerTemp,'world-native-preopen-epoch');mkdirSync(runnerTemp);
  const osCommit=repo(osRoot,'OS exact'),worldCommit=repo(worldRoot,'World exact'),expected={osCommit,worldCommit};
  const env={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'samuelq800/econmind-os',GITHUB_REF:'refs/heads/main',GITHUB_JOB:'season1-native-epoch-protected',GITHUB_SHA:osCommit,GITHUB_WORKFLOW_SHA:osCommit,GITHUB_WORKSPACE:osRoot,RUNNER_TEMP:runnerTemp};
  const p=measureFirstEpochNativeCheckouts(env,expected);assert.equal(p.osCheckout,osCommit);assert.equal(p.worldCheckout,worldCommit);assert(isMeasuredFirstEpochNativeCheckout(p));assert(!isMeasuredFirstEpochNativeCheckout({...p}));assert.throws(()=>sealMeasuredAuthenticatedFirstEpochContext({nativeContext:{}}),/MEASURED_CONTEXT_PROVENANCE/);
  assert.throws(()=>measureFirstEpochNativeCheckouts(env,{...expected,worldCommit:'a'.repeat(40)}),/DIRTY_OR_WRONG_HEAD/);
  writeFileSync(path.join(worldRoot,'untracked.txt'),'x');assert.throws(()=>measureFirstEpochNativeCheckouts(env,expected),/DIRTY_OR_WRONG_HEAD/);unlinkSync(path.join(worldRoot,'untracked.txt'));
  writeFileSync(path.join(osRoot,'source.txt'),'modified');assert.throws(()=>measureFirstEpochNativeCheckouts(env,expected),/DIRTY_OR_WRONG_HEAD/);git(osRoot,'checkout','--','source.txt');
  const fake=path.join(base,'os-link');symlinkSync(osRoot,fake);assert.throws(()=>measureFirstEpochNativeCheckouts({...env,GITHUB_WORKSPACE:fake},expected),/EXACT_REAL_ROOT/);
  assert.throws(()=>measureFirstEpochNativeCheckouts({...env,GITHUB_JOB:'wrong'},expected),/NATIVE_CONTEXT/);
 }finally{rmSync(base,{recursive:true,force:true});}
});
