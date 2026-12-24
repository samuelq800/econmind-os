/** Alternative exact normal-merge evidence for the single integrated World C
 * review. Never equate a draft, commit creation or a squash of unreviewed code
 * with production authorization. Original B merge requirements are unchanged. */
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
const repo='/repos/samuelq800/econmind-os-world-simulation';
const need=(ok,code)=>{if(!ok)throw Error('WORLD_C_INTEGRATED_'+code);};
export const integrated=Object.freeze({
 pr:281,head:'d0eba53decb056dd1433e25e12f370fe6151ecdf',tree:'965de677a6b4d55bfa9bfc0a2bf6212e09dd60b1',
 normalMerge:'bb992b455c293b5cb81f4f569c492cf7d65b60c3',normalBase:'d6ed6c4dbbbb2ae74c4b468c6c884080f07e7095',
 schemaFix:'8971a689d744495c9357c8469ee41e92ceafe718',schemaFixTree:'02965d4e0b6e76960b6856cd64b939a27b95148c',
 originalReview:'dacad51201b0c84e9177716c4a53e5cfac9af397',originalReviewTree:'44e58d6be719a8968659cb24810cbd9f8f702da1',
 sourceMerge:'803789cee1151f418660a5780f0a8eb6193a9a26',sourceTree:'47bb878abb2b8b13b1bdc310280b127e49f8a419',
 parents:['c184e2b8aed394bb8271a0c594e8477feb3bffb3','6a597f9904818d337f738f180228076265aa733c','a8fe2a3f9882ed40967bcbd78fb9b09b103b3542','c8d8258f77358522be0459102a3cff11cae3e9cc','b0a96a3ff218935a77d41901c89c4f014b1592bb','d45a946eff140f42af4872ce62721edc0ee96f22','06a29360b8dab2383d29a80c87f40e7842db4f93','f51c0687c8d43e3fc79f5430292c2067b1e0565b'],
 workflows:[
 'V09 PostgreSQL candidate','Central Bank OMO CHUNKED source review (isolated)','Social match CHUNKED source review (isolated)','Chunked legacy Finance policy strict review (isolated)','Social licence CHUNKED source review (isolated)','Protected C source owner assembly review (isolated)','Finance Social CHUNKED source review (isolated)','Social prefix CHUNKED source review (isolated)','Day-one FX CHUNKED custody review (isolated)','Chunked opening compatibility review (isolated)','Chunked legacy source adapter review (isolated)','Native bounded Office projection review (isolated)','B to C Finance capacity compatibility review (isolated)','Season 1 fixed H0 review','Office connection contracts and client regressions'
 ]
});
const commit=/^[a-f0-9]{40}$/u;
export function worldEvidenceRoute(route){
 return /^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/\d+|branches\/main|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(route) ||
 [repo+'/pulls/281/reviews?per_page=100',repo+'/git/commits/'+integrated.head,repo+'/git/commits/'+integrated.sourceMerge,repo+'/git/commits/'+integrated.schemaFix,repo+'/git/commits/'+integrated.originalReview,repo+'/git/commits/'+integrated.normalMerge,repo+'/actions/runs?head_sha='+integrated.head+'&event=pull_request&per_page=100'].includes(route);
}
export async function publicWorldGet(route){
 need(worldEvidenceRoute(route),'FIXED_READ_ROUTE');
 for(let i=0;i<4;i++){
  const r=await fetch('https://api.github.com'+route,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if(r.ok){need(!r.headers.get('link')?.includes('rel="next"'),'PAGINATION_UNVERIFIED');return r.json();}
  if(r.status!==403||i===3)throw Error('WORLD_C_INTEGRATED_EVIDENCE_'+r.status);
 }
}
/** Returns false only for the still-open (not merged) integration; callers
 * then apply the original per-PR required exact normal merges. */
export async function verifyIntegratedWorldC(m,get){
 const p=await get(repo+'/pulls/'+integrated.pr);
 if(p?.merged===false)return false;
 need(p?.merged===true&&p.base?.ref==='main'&&p.head?.sha===integrated.head&&commit.test(p.merge_commit_sha??'')&&p.merge_commit_sha===integrated.normalMerge,'EXACT_NORMAL_MERGE');
 const [head,original,schemaFix,originalReview,normalMerge,review,ci,cmp]=await Promise.all([
  get(repo+'/git/commits/'+integrated.head),get(repo+'/git/commits/'+integrated.sourceMerge),
  get(repo+'/git/commits/'+integrated.schemaFix),get(repo+'/git/commits/'+integrated.originalReview),get(repo+'/git/commits/'+integrated.normalMerge),
  get(repo+'/pulls/281/reviews?per_page=100'),
  get(repo+'/actions/runs?head_sha='+integrated.head+'&event=pull_request&per_page=100'),
  get(repo+'/compare/'+p.merge_commit_sha+'...'+m.worldCommit)
 ]);
 need(head?.sha===integrated.head&&head.tree?.sha===integrated.tree&&JSON.stringify(head.parents?.map(x=>x.sha))===JSON.stringify([integrated.schemaFix,integrated.normalBase])&&
 schemaFix?.sha===integrated.schemaFix&&schemaFix.tree?.sha===integrated.schemaFixTree&&JSON.stringify(schemaFix.parents?.map(x=>x.sha))===JSON.stringify([integrated.originalReview])&&
 originalReview?.sha===integrated.originalReview&&originalReview.tree?.sha===integrated.originalReviewTree&&JSON.stringify(originalReview.parents?.map(x=>x.sha))===JSON.stringify([integrated.sourceMerge])&&
 original?.sha===integrated.sourceMerge&&original.tree?.sha===integrated.sourceTree&&JSON.stringify(original.parents?.map(x=>x.sha))===JSON.stringify(integrated.parents),'EXACT_SOURCE_TREE_AND_PARENTS');
 need(normalMerge?.sha===integrated.normalMerge&&normalMerge.tree?.sha===integrated.tree&&JSON.stringify(normalMerge.parents?.map(x=>x.sha))===JSON.stringify([integrated.normalBase]),'EXACT_SQUASH_TREE_AND_PARENT');
 need(cmp.behind_by===0&&['ahead','identical'].includes(cmp.status),'NORMAL_MERGE_ANCESTRY');
 // Exact latest decision from the second existing administrator only.
 const decisions=Array.isArray(review)?review.filter(x=>x.user?.id===FIXED.reviewerId&&['APPROVED','CHANGES_REQUESTED','DISMISSED'].includes(x.state)).sort((a,b)=>Number(b.id)-Number(a.id)):[];
 need(decisions[0]?.state==='APPROVED'&&decisions[0].commit_id===integrated.head,'INDEPENDENT_EXACT_APPROVAL');
 need(Array.isArray(ci?.workflow_runs),'CHECKS_UNVERIFIED');
 for(const name of integrated.workflows){
  const latest=ci.workflow_runs.filter(x=>x.name===name&&x.head_sha===integrated.head&&x.event==='pull_request').sort((a,b)=>Number(b.id)-Number(a.id))[0];
  need(latest?.status==='completed'&&latest.conclusion==='success','EXACT_CHECKS_REQUIRED');
 }
 return true;
}
