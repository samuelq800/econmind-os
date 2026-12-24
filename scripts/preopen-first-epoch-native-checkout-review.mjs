/** Measure the two exact protected-run source checkouts. Read-only git calls;
 * no network, checkout, commit, credentials, write or issuance authority. */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import path from 'node:path';
const need=(v,c)=>{if(!v)throw Error('FIRST_EPOCH_CHECKOUT_'+c)};
const sha=/^[a-f0-9]{40}$/;
const genuine=new WeakSet(),measuredRoots=new WeakMap();
const candidatePath='docs/reviews/preopen-recovery-20261224/preopen-epoch-owner-review-candidate.sql';
const candidatePin='fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a';
function root(p){need(typeof p==='string'&&path.isAbsolute(p)&&p===path.resolve(p),'ABSOLUTE_ROOT');let r;try{r=realpathSync(p)}catch{throw Error('FIRST_EPOCH_CHECKOUT_NO_ROOT')}need(r===p,'EXACT_REAL_ROOT');return r;}
function git(root,args,raw=false){
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_')));
 try{const result=execFileSync('git',['-c','core.fsmonitor=false','-c','core.hooksPath=/dev/null','-C',root,...args],{encoding:'utf8',env,stdio:['ignore','pipe','ignore'],timeout:10000,maxBuffer:1_000_000});return raw?result:result.trim();}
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
 genuine.add(proof);measuredRoots.set(proof,Object.freeze({osRoot,worldRoot}));return proof;
}
export const isMeasuredFirstEpochNativeCheckout=x=>genuine.has(x);

// Read bytes only from the fixed reviewed Git object, never from a caller path
// or digest. Re-measure the actual checkout before using the pinned candidate.
export function readMeasuredFirstEpochOwnerCandidate(proof,intent){
 need(genuine.has(proof)&&intent?.worldCommit===proof.worldCheckout&&intent?.osCommit===proof.osCheckout&&intent?.expectedCandidateSqlSha256===candidatePin,'OWNER_CANDIDATE_BINDING');
 const {osRoot,worldRoot:r}=measuredRoots.get(proof);measure(osRoot,proof.osCheckout);measure(r,proof.worldCheckout);
 const entry=git(r,['ls-tree',proof.worldCheckout,'--',candidatePath]);
 need(/^100644 blob [a-f0-9]{40}	/.test(entry)&&entry.endsWith('	'+candidatePath),'OWNER_CANDIDATE_GIT_OBJECT');
 const sql=git(r,['show',proof.worldCheckout+':'+candidatePath],true);
 need(createHash('sha256').update(sql).digest('hex')===candidatePin,'OWNER_CANDIDATE_SHA256');
 return sql;
}
