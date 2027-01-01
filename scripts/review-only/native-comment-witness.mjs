/** Read-only witness of a real GitHub issue_comment event. Never authorizes a release. */
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const repo='samuelq800/econmind-os', repositoryId=1308370230, issueId=7218467753, issueNumber=253, actorId=134145263;
const path='.github/workflows/native-comment-witness.yml', prefix='Season 1 native comment witness ';
const body='ECONMIND_NATIVE_WITNESS_V1\nNon-production identity witness only. No manifest, secret or deployment request.';
const known=u=>u?.id===actorId&&u?.login==='Lagesan'&&u?.type==='User';
const id=x=>Number.isSafeInteger(x)&&x>0;
const exactIssue=x=>x?.id===issueId&&x.number===issueNumber&&x.state==='open'&&!x.pull_request;
const exactComment=x=>id(x?.id)&&known(x.user)&&x.author_association==='COLLABORATOR'&&x.body===body&&x.created_at===x.updated_at&&Number.isFinite(Date.parse(x.created_at))&&x.issue_url==='https://api.github.com/repos/'+repo+'/issues/'+issueNumber;
const need=(b,c)=>{if(!b)throw Error('NATIVE_WITNESS_'+c);};
export function verifyWitness({event,env,actualComment,actualIssue,run,main,now=Date.now()}){
 need(env.GITHUB_EVENT_NAME==='issue_comment'&&env.GITHUB_REPOSITORY===repo&&env.GITHUB_REPOSITORY_ID===String(repositoryId)&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_WORKFLOW_REF===repo+'/'+path+'@refs/heads/main'&&env.GITHUB_ACTOR_ID===String(actorId)&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_JOB==='witness'&&/^[0-9a-f]{40}$/.test(env.GITHUB_SHA??''),'ENV');
 need(event.action==='created'&&event.repository?.id===repositoryId&&event.repository.full_name===repo&&event.repository.default_branch==='main'&&known(event.sender)&&exactIssue(event.issue)&&exactIssue(actualIssue)&&actualIssue.locked===true,'EVENT_ISSUE');
 need(exactComment(event.comment)&&exactComment(actualComment)&&event.comment.id===actualComment.id&&event.comment.created_at===actualComment.created_at,'COMMENT');
 const created=Date.parse(actualComment.created_at), started=Date.parse(run?.created_at);
 need(created<=started&&started<=now&&now-created<=3600000,'TIME');
 need(run?.id===Number(env.GITHUB_RUN_ID)&&id(run.id)&&run.event==='issue_comment'&&run.run_attempt===1&&run.status==='in_progress'&&run.path===path&&run.head_branch==='main'&&run.head_sha===env.GITHUB_SHA&&known(run.actor)&&known(run.triggering_actor)&&run.display_title===prefix+actualComment.id&&main.name==='main'&&main.commit.sha===env.GITHUB_SHA,'RUN_MAIN');
 return {commentId:actualComment.id,runId:run.id,actorId,repositoryId,issueId};
}
async function cli(){
 const env=process.env;const event=JSON.parse(await readFile(env.GITHUB_EVENT_PATH,'utf8'));
 need(env.GITHUB_TOKEN&&id(event.comment?.id)&&event.issue?.number===issueNumber&&known(event.sender),'PRECHECK');
 const get=async route=>{const r=await fetch('https://api.github.com/repos/'+repo+route,{headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,Accept:'application/vnd.github+json'},redirect:'error',signal:AbortSignal.timeout(15000)});need(r.ok,'READ');return r.json();};
 const [actualComment,actualIssue,run,main]=await Promise.all([get('/issues/comments/'+event.comment.id),get('/issues/'+issueNumber),get('/actions/runs/'+Number(env.GITHUB_RUN_ID)),get('/branches/main')]);
 console.log('NATIVE_COMMENT_WITNESS_READ_ONLY_PASS '+JSON.stringify(verifyWitness({event,env,actualComment,actualIssue,run,main})));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)cli().catch(e=>{console.error(String(e.message));process.exitCode=1;});
