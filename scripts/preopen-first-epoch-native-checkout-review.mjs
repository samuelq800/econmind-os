/** Measure the two exact protected-run source checkouts. Read-only git calls;
 * no network, checkout, commit, credentials, write or issuance authority. */
import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import path from 'node:path';
const need=(v,c)=>{if(!v)throw Error('FIRST_EPOCH_CHECKOUT_'+c)};
const sha=/^[a-f0-9]{40}$/;
const genuine=new WeakSet();
function root(p){need(typeof p==='string'&&path.isAbsolute(p)&&p===path.resolve(p),'ABSOLUTE_ROOT');let r;try{r=realpathSync(p)}catch{throw Error('FIRST_EPOCH_CHECKOUT_NO_ROOT')}need(r===p,'EXACT_REAL_ROOT');return r;}
function git(root,args){
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_')));
 try{return execFileSync('git',['-c','core.fsmonitor=false','-c','core.hooksPath=/dev/null','-C',root,...args],{encoding:'utf8',env,stdio:['ignore','pipe','ignore'],timeout:10000,maxBuffer:1_000_000}).trim();}
 catch{throw Error('FIRST_EPOCH_CHECKOUT_GIT')}
}
function measure(rootPath,expected){
 const r=root(rootPath);need(sha.test(expected)&&git(r,['rev-parse','--show-toplevel'])===r,'GIT_ROOT');
 const head=git(r,['rev-parse','HEAD']);need(head===expected&&!git(r,['status','--porcelain=v1','--untracked-files=all']),'DIRTY_OR_WRONG_HEAD');return head;
}
export function measureFirstEpochNativeCheckouts(env,expected){
 need(env?.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY==='samuelq800/econmind-os'&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_JOB==='season1-native-epoch-protected'&&env.GITHUB_SHA===expected?.osCommit&&env.GITHUB_WORKFLOW_SHA===expected?.osCommit&&sha.test(expected?.worldCommit??''),'NATIVE_CONTEXT');
 const osRoot=root(env.GITHUB_WORKSPACE),temp=root(env.RUNNER_TEMP),worldRoot=path.join(temp,'world-native-preopen-epoch');
 need(osRoot!==worldRoot&&!worldRoot.startsWith(osRoot+'/')&&!osRoot.startsWith(worldRoot+'/'),'DISJOINT_CHECKOUTS');
 const proof=Object.freeze({osCheckout:measure(osRoot,expected.osCommit),worldCheckout:measure(worldRoot,expected.worldCommit)});
 genuine.add(proof);return proof;
}
export const isMeasuredFirstEpochNativeCheckout=x=>genuine.has(x);
