/** Fixed C original registration candidate. No database client in this module.
 * A separately approved protected workflow must bind the exact transaction hash.
 * The review-only renderer is unchanged and remains permanently non-executable.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {prepareNativeRegistrarParameters} from "./c-native-registrar-parameter-plan.mjs";
import {bindCRegistrarSourcePair} from "./c-registrar-source-pair-review.mjs";
import {splitCOriginalReadbackReview} from "./split-c-registrar-owner-readback-review.mjs";
const H = s => createHash("sha256").update(s).digest("hex");
const W = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const q = s => {assert.equal(typeof s,"string"); const t="$c_original_"+H(s).slice(0,16)+"$";assert.ok(!s.includes(t));return t+s+t;};
const assertSQL = (tag, condition, error) => "DO $"+tag+"$ BEGIN IF ("+condition+") IS DISTINCT FROM TRUE THEN RAISE EXCEPTION '"+error+"'; END IF; END $"+tag+"$;";
export function renderProtectedCOriginal(scope, input) {
 assert.ok(scope==="industry" || scope==="rent");
 bindCRegistrarSourcePair(input.industryPlanBytes,input.rentPlanBytes);
 const params=prepareNativeRegistrarParameters(input.industryBytes,input.rentBytes);
 const i=JSON.parse(input.industryPlanBytes), r=JSON.parse(input.rentPlanBytes);
 const locked=i.reviewSteps.find(x=>x.id==="review-only-native-txn").query;
 assert.equal(locked,r.reviewQueries.lockedGate);
 assert.equal(locked.split("$1").length,2);
 const gate="DO $gate$ DECLARE x record; BEGIN SELECT * INTO STRICT x FROM ("+locked.replace("$1",q(W))+") g; IF (x.locked_transaction AND x.installer AND x.target AND x.h0 AND x.post_b_history_empty AND x.runtime_empty) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'C_ORIGINAL_LOCKED_H0_REQUIRED'; END IF; END $gate$;";
 const base="world_v2_"+(scope==="industry"?"industry":"beneficial_rent")+"_source_";
 const owner=base+"owner", publisher=base+"publisher";
 const graph=scope==="industry"?i.reviewSteps.find(x=>x.id==="capture-graph").query:r.reviewQueries.graph;
 const attrs=scope==="industry"?i.reviewSteps.find(x=>x.id==="capture-graph").roleShapeQuery:r.reviewQueries.roleShape;
 const roles="'"+owner+"'::regrole,'"+publisher+"'::regrole";
 const intact="NOT EXISTS ((SELECT * FROM c_original_graph EXCEPT ALL SELECT * FROM ("+graph+") a) UNION ALL (SELECT * FROM ("+graph+") a EXCEPT ALL SELECT * FROM c_original_graph)) AND NOT EXISTS ((SELECT * FROM c_original_roles EXCEPT ALL SELECT * FROM ("+attrs+") a) UNION ALL (SELECT * FROM ("+attrs+") a EXCEPT ALL SELECT * FROM c_original_roles))";
 const graphGuard=assertSQL("graph",intact,"C_ORIGINAL_ROLE_GRAPH_DRIFT");
 const roleGuard=assertSQL("baseline","(SELECT count(*) FROM pg_auth_members WHERE roleid IN ("+roles+") AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)=2 AND (SELECT count(*) FROM pg_auth_members WHERE roleid IN ("+roles+") AND member='postgres'::regrole)=2 AND NOT pg_has_role('postgres','"+owner+"','SET') AND NOT pg_has_role('postgres','"+publisher+"','SET')","C_ORIGINAL_UNEXPECTED_MEMBERSHIP");
 const open=role=>["GRANT "+role+" TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;","SET LOCAL ROLE "+role+";",assertSQL("identity","current_user='"+role+"' AND session_user='postgres'","C_ORIGINAL_ROLE_REQUIRED")];
 const close=role=>["RESET ROLE;","REVOKE "+role+" FROM postgres GRANTED BY postgres;",graphGuard,roleGuard];
 const proof=splitCOriginalReadbackReview(input.readbackBytes)[scope];
 const readback=(empty)=>{const condition=scope==="industry"?(empty?"x.valid_owner_context AND x.facility_count=0 AND x.deposit_count=0 AND x.no_revocations":"x.valid_owner_context AND x.facility_count=238 AND x.deposit_count=140 AND x.industry_exact AND x.deposit_exact AND x.no_revocations"):(empty?"x.valid_owner_context AND x.rent_count=0 AND x.no_revocations":"x.valid_owner_context AND x.rent_count=70 AND x.rent_exact AND x.no_revocations");return "DO $proof$ DECLARE x record; BEGIN SELECT * INTO STRICT x FROM ("+proof.query+") p; IF ("+condition+") IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'C_ORIGINAL_EXACT_READBACK_REQUIRED'; END IF; END $proof$;";};
 const ownerWorld="SELECT set_config('econmind."+(scope==="industry"?"industry_source_world":"beneficial_rent_world")+"',"+q(W)+",true);";
 let action;
 if(scope==="industry"){
  const [world,checksums,originals]=params.industry.temporaryInputValues;
  const groups=params.industry.groups.flatMap(g=>g.countries.map(country=>({country,facilities:g.expected.filter(x=>x.country_id===country).map(x=>x.facility_id).sort()})));
  action="DO $industry$ DECLARE c jsonb; got text[]; total int:=0; BEGIN FOR c IN SELECT value FROM jsonb_array_elements("+q(JSON.stringify(groups))+"::jsonb) LOOP SELECT array_agg(facility_id ORDER BY facility_id) INTO got FROM world_v2.register_postwar_industry_originals("+q(world)+",c->>'country',"+q(checksums)+","+q(originals)+"::jsonb); IF coalesce(to_jsonb(got),'[]'::jsonb) IS DISTINCT FROM c->'facilities' THEN RAISE EXCEPTION 'C_ORIGINAL_INDUSTRY_ROSTER'; END IF; total:=total+coalesce(cardinality(got),0); END LOOP; IF total<>238 THEN RAISE EXCEPTION 'C_ORIGINAL_INDUSTRY_TOTAL'; END IF; END $industry$;";
 }else{
  const [world,bundle,digest]=params.rent.values;
  action="DO $rent$ DECLARE n int; BEGIN SELECT world_v2.register_postwar_beneficial_rent_source("+q(world)+","+q(bundle)+","+q(digest)+") INTO STRICT n; IF n<>70 THEN RAISE EXCEPTION 'C_ORIGINAL_RENT_TOTAL'; END IF; END $rent$;";
 }
 const sql=["BEGIN ISOLATION LEVEL SERIALIZABLE;","SET LOCAL lock_timeout='5s';","SET LOCAL statement_timeout='150s';",gate,"LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;",gate,"CREATE TEMP TABLE c_original_graph ON COMMIT DROP AS "+graph+";","CREATE TEMP TABLE c_original_roles ON COMMIT DROP AS "+attrs+";",roleGuard,...open(owner),ownerWorld,readback(true),...close(owner),gate,...open(publisher),action,...close(publisher),gate,...open(owner),ownerWorld,readback(false),...close(owner),gate,graphGuard,roleGuard,"COMMIT;",""].join("\n");
 return Object.freeze({scope,sql,sha256:H(sql),proofSha256:proof.sha256,canStart:false,requiresProtectedApproval:true});
}
