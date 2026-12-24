import {renderIssuerTransactionReview} from "./preopen-ticket-issuer-transaction-review.mjs";
const requireOk=(ok,c)=>{if(!ok)throw Error("NATIVE_PREOPEN_TICKET_"+c)};
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
function once(s,a,b){requireOk(s.split(a).length===2,"SQL_MARKER");return s.replace(a,()=>b)}
// This executable program is ONLY reached after exact native approval, current main,
// approved host proof and a short-lived live login observation. The review file
// itself remains immutable rollback-only; this builds a separate execution plan.
export function renderBoundTicket(manifest,original,now=Date.now()){
 const r=renderIssuerTransactionReview(manifest,original,now);
 const sentinel="do $review$ begin raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_TICKET'; end $review$;";
 const first="do $issue_review$\ndeclare current_timepoint timestamptz := clock_timestamp();\nbegin\n";
 const end="  if not exists(select from world_v2.runtime_opening_admission a";
 const st=r.sql.indexOf(first),en=r.sql.indexOf(end,st);
 requireOk(st>=0&&en>st,"ORIGINAL_SESSION_GUARD");
 // Guard session/target first, and verify the actual immutable imported source
 // and H0 gates before temporarily entering either original business owner.
 const originalSession=r.sql.slice(st+first.length,en);
 const w=q(manifest.worldId),f=q(manifest.targetSha256);
 const guard=`do $native_ticket_guard$ declare current_timepoint timestamptz := clock_timestamp(); begin
${originalSession}
 if (select count(*)=1 and bool_and(seed_fingerprint='sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a' and target_sha256=${f} and release_manifest_sha256=${q(manifest.releaseSha256)} and native_run_id=51081383307 and authorization_manifest_sha256='4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f' and octet_length(rows_jsonl)=2255861 and length(rows_jsonl)-length(replace(rows_jsonl,chr(10),''))=490 and encode(sha256(convert_to(rows_jsonl,'UTF8')),'hex')='8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee') from world_v2.opening_seed_simulation_source where world_id=${w}) is not true
 or exists(select from world_v2.command_submission where world_id=${w})
 or exists(select from world_v2.authoritative_event where world_id=${w})
 or exists(select from world_v2.runtime_read_seat where world_id=${w})
 then raise exception 'PREOPEN_NATIVE_ACTUAL_490_H0_REQUIRED'; end if;
 end $native_ticket_guard$;`;
 let sql=once(r.sql,sentinel,"-- exact native intent, protected approval and signed live host observation verified in caller");
 sql=once(sql,"lock table world_v2.preopen_ticket in share row exclusive mode;\nlock table world_v2.world_head in share row exclusive mode;","lock table world_v2.world_head in share row exclusive mode;\nlock table world_v2.preopen_ticket in share row exclusive mode;\n"+guard);
 sql=once(sql,"\nrollback;\n","\ncommit;\n");
 requireOk(sql.indexOf("end $native_ticket_guard$;")<sql.indexOf("grant world_v2_admission_owner")&&sql.indexOf("end $owner_restored$;")<sql.indexOf("insert into world_v2.preopen_ticket")&&!/grant create on schema/i.test(sql)&&!sql.includes("REVIEW_ONLY_UNBOUND_PREOPEN_TICKET")&&sql.trimEnd().endsWith("commit;"),"SQL_ORDER");
 return sql;
}
