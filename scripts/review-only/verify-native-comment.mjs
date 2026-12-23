/** REVIEW ONLY. No workflow or execution entry point. An authenticated GitHub
 * issue_comment may convey a signed-in Lagesan's exact nonsecret manifest.
 * This guard does not replace native environment approval or SQL checks.
 * Caller must pin the approved repository, dedicated issue, workflow etc in
 * reviewed main code; policy never originates from the event itself. */
import {createHash} from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex');
const hash=/^[0-9a-f]{64}$/;
const git=/^[0-9a-f]{40}$/;
const id=x=>Number.isSafeInteger(x)&&x>0;
const canonical=x=>JSON.stringify(sort(x));
function sort(x){if(Array.isArray(x))return x.map(sort);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])]));return x}
function need(b,c){if(!b)throw Error('NATIVE_COMMENT_'+c)}
export function parseComment(body,validateManifest){
 need(typeof body==='string'&&Buffer.byteLength(body)<=18000,'SIZE');
 const m=/^ECONMIND_NATIVE_RELEASE_V1\n([0-9a-f]{64})\n([^\r\n]+)$/.exec(body);
 need(m&&m[0]===body&&hash.test(m[1]),'FORMAT');
 let payload;try{payload=JSON.parse(m[2])}catch{throw Error('NATIVE_COMMENT_JSON')}
 need(payload&&typeof payload==='object'&&!Array.isArray(payload)&&canonical(payload)===m[2]&&sha(m[2])===m[1],'CANONICAL');
 validateManifest(payload);
 return {payload,raw:m[2],digest:m[1]};
}
const knownUser=(u,p)=>u?.id===p.dispatcherId&&u?.login===p.dispatcherLogin&&u?.type==='User';
function validComment(c,p){
 return id(c?.id)&&knownUser(c.user,p)&&c.author_association===p.authorAssociation&&
 typeof c.created_at==='string'&&c.created_at===c.updated_at&&Number.isFinite(Date.parse(c.created_at));
}
export function verifyCommentContext({event,env,run,comment,issue,main,policy:p,validateManifest,now=Date.now()}){
 need(id(p.repositoryId)&&id(p.issueId)&&id(p.issueNumber)&&p.dispatcherId===134145263&&p.dispatcherLogin==='Lagesan'&&p.repository==='samuelq800/econmind-os'&&typeof p.workflowPath==='string','POLICY');
 need(env.GITHUB_EVENT_NAME==='issue_comment'&&env.GITHUB_REPOSITORY===p.repository&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_ACTOR_ID===String(p.dispatcherId)&&env.GITHUB_WORKFLOW_REF===p.repository+'/'+p.workflowPath+'@refs/heads/main'&&git.test(env.GITHUB_SHA)&&[p.preflightJob,p.protectedJob].includes(env.GITHUB_JOB),'ENV');
 need(event.action==='created'&&event.repository?.id===p.repositoryId&&event.repository?.full_name===p.repository&&event.repository?.default_branch==='main'&&knownUser(event.sender,p),'EVENT');
 need(event.issue?.id===p.issueId&&event.issue?.number===p.issueNumber&&!event.issue.pull_request&&event.issue.state==='open'&&issue?.id===p.issueId&&issue.number===p.issueNumber&&!issue.pull_request&&issue.state==='open','ISSUE');
 need(validComment(event.comment,p)&&validComment(comment,p)&&event.comment.id===comment.id&&event.comment.body===comment.body&&event.comment.created_at===comment.created_at,'COMMENT_IDENTITY');
 need(comment.issue_url==='https://api.github.com/repos/'+p.repository+'/issues/'+p.issueNumber,'COMMENT_ROUTE');
 const x=parseComment(comment.body,validateManifest);
 const created=Date.parse(comment.created_at), expires=Date.parse(x.payload.expiresAt);
 need(created<=now&&created>=now-3600000&&expires>now&&expires<=created+3600000,'EXPIRY');
 need(x.payload.osCommit===env.GITHUB_SHA&&main.name==='main'&&main.commit.sha===env.GITHUB_SHA,'MAIN');
 const expectedTitle=p.titlePrefix+comment.id;
 need(run?.id===Number(env.GITHUB_RUN_ID)&&id(run.id)&&run.event==='issue_comment'&&run.status==='in_progress'&&run.run_attempt===1&&run.path===p.workflowPath&&run.head_branch==='main'&&run.head_sha===env.GITHUB_SHA&&knownUser(run.actor,p)&&knownUser(run.triggering_actor,p)&&run.display_title===expectedTitle,'RUN');
 need(Date.parse(run.created_at)>=created&&Date.parse(run.created_at)<=expires,'RUN_TIME');
 return {...x,commentId:comment.id,expectedTitle};
}
/** Caller retrieves full, paginated API result for both reviewed original and
 * alternate workflow and serializes production attempts via an unchanged
 * protection/environment group. A repeated manifest or comment is rejected. */
export function verifyNoReplay(runs,{currentRunId,digest,commentId,titlePrefix,commentDigests}) {
 need(Array.isArray(runs)&&id(currentRunId)&&hash.test(digest)&&id(commentId)&&typeof titlePrefix==='string'&&titlePrefix.length>0&&commentDigests&&typeof commentDigests==='object','REPLAY_INPUT');
 const same=[];
 for(const run of runs){
   need(id(run?.id)&&typeof run.display_title==='string','REPLAY_ROW');
   const t=run.display_title;
   if(t.startsWith(titlePrefix)){
      const suffix=t.slice(titlePrefix.length),n=Number(suffix);
      need(/^[1-9][0-9]{0,15}$/.test(suffix)&&id(n)&&hash.test(commentDigests[suffix]??''),'REPLAY_COMMENT_PROOF');
      if(n===commentId||commentDigests[suffix]===digest)same.push(run);
   } else if(t.includes(digest))same.push(run);
 }
 need(commentDigests[String(commentId)]===digest&&same.length===1&&same[0].id===currentRunId,'REPLAY');
 return true;
}
