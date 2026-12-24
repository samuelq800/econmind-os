import test from 'node:test';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {mkdtempSync,realpathSync,mkdirSync,readFileSync,writeFileSync,unlinkSync,symlinkSync,rmSync} from 'node:fs';import path from 'node:path';import os from 'node:os';
import {measureFirstEpochNativeCheckouts,isMeasuredFirstEpochNativeCheckout,readMeasuredFirstEpochOwnerCandidate} from './preopen-first-epoch-native-checkout-review.mjs';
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

test('measured owner candidate is the fixed World Git blob, preserves exact bytes and rejects caller drift',()=>{
 const base=realpathSync(mkdtempSync(path.join(os.tmpdir(),'first-epoch-owner-candidate-')));
 const relative='docs/reviews/preopen-recovery-20261224/preopen-epoch-owner-review-candidate.sql';
 const expectedCandidateSqlSha256='fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a';
 const raw=readFileSync(path.join(process.env.WORLD_EPOCH_REVIEW_ROOT,relative),'utf8');
 try{
  const osRoot=path.join(base,'os'),temp=path.join(base,'temp'),worldRoot=path.join(temp,'world-native-preopen-epoch');mkdirSync(temp);
  const osCommit=repo(osRoot,'OS'),unused=repo(worldRoot,'World');assert(unused);
  const file=path.join(worldRoot,relative);mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file,raw);
  git(worldRoot,'add',relative);git(worldRoot,'commit','--quiet','-m','exact original');
  const worldCommit=git(worldRoot,'rev-parse','HEAD'),intent={osCommit,worldCommit,expectedCandidateSqlSha256};
  const env={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'samuelq800/econmind-os',GITHUB_REF:'refs/heads/main',GITHUB_JOB:'season1-native-epoch-protected',GITHUB_SHA:osCommit,GITHUB_WORKFLOW_SHA:osCommit,GITHUB_WORKSPACE:osRoot,RUNNER_TEMP:temp};
  const p=measureFirstEpochNativeCheckouts(env,intent);assert.equal(readMeasuredFirstEpochOwnerCandidate(p,intent),raw);
  writeFileSync(path.join(osRoot,'source.txt'),'changed after initial measurement');assert.throws(()=>readMeasuredFirstEpochOwnerCandidate(p,intent),/DIRTY_OR_WRONG_HEAD/);git(osRoot,'checkout','--','source.txt');
  assert.throws(()=>readMeasuredFirstEpochOwnerCandidate({...p},intent),/OWNER_CANDIDATE_BINDING/);
  assert.throws(()=>readMeasuredFirstEpochOwnerCandidate(p,{...intent,expectedCandidateSqlSha256:'a'.repeat(64)}),/OWNER_CANDIDATE_BINDING/);
  writeFileSync(file,raw+'\n');assert.throws(()=>readMeasuredFirstEpochOwnerCandidate(p,intent),/DIRTY_OR_WRONG_HEAD/);
  git(worldRoot,'add',relative);git(worldRoot,'commit','--quiet','-m','different source');
  const drift={...intent,worldCommit:git(worldRoot,'rev-parse','HEAD')};assert.throws(()=>readMeasuredFirstEpochOwnerCandidate(measureFirstEpochNativeCheckouts(env,drift),drift),/OWNER_CANDIDATE_SHA256/);
  unlinkSync(file);symlinkSync('other.sql',file);git(worldRoot,'add',relative);git(worldRoot,'commit','--quiet','-m','symlink');
  const link={...intent,worldCommit:git(worldRoot,'rev-parse','HEAD')};assert.throws(()=>readMeasuredFirstEpochOwnerCandidate(measureFirstEpochNativeCheckouts(env,link),link),/OWNER_CANDIDATE_GIT_OBJECT/);
 }finally{rmSync(base,{recursive:true,force:true});}
});
