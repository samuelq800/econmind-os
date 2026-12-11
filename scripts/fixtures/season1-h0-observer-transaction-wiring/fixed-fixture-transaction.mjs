/** DISPOSABLE FIXTURE ONLY. No production registrar or HTTP route. */
import { createHash } from "node:crypto";
import { describeCandidate, verifyCandidate } from "../season1-h0-observer-transaction-contract/contract.mjs";

const boot = 'world_v2_h0_observer_bootstrap';
const observer = 'world_v2_season1_h0_observer';
const anchor = 'create role world_v2_season1_h0_writer login';
const bind = 'select pg_temp.activate_observer($1::text)';
const drop = 'drop function pg_temp.activate_observer(text);';
const helper = `create function pg_temp.activate_observer(verifier text) returns void
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $body$
begin
 if current_user <> '${boot}' or verifier is null or verifier !~ '^SCRAM-SHA-256[$]4096:[A-Za-z0-9+/]{22}==[$][A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$' then raise exception 'OBSERVER_CREDENTIAL_INPUT_REJECTED'; end if;
 execute format('ALTER ROLE ${observer} PASSWORD %L',verifier);
exception when others then raise exception 'OBSERVER_CREDENTIAL_INPUT_REJECTED'; end $body$;`;

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fail = () => Error("H0_FIXTURE_TRANSACTION_REJECTED");
const must = (ok) => { if (!ok) throw fail(); };
const inputKeys = ["policy", "signedAction", "signedAudit", "template", "verifiedOriginal"];
const matches = (record, expected) => record && Object.keys(record).length === Object.keys(expected).length &&
  Object.entries(expected).every(([key, value]) => record[key] === value);
const assertTime = (expiresAt, now) => must(Number.isFinite(now) && now < Date.parse(expiresAt));

// Private fixed fixture probe uses live connection facts, not caller-supplied target.
const probe = `select current_setting('h0.observer_commission_fixture',true) as marker,
  current_setting('log_parameter_max_length') as log_parameter_max_length,
  current_setting('log_parameter_max_length_on_error') as log_parameter_max_length_on_error,
  session_user as login, current_user as effective, current_setting('role') as role,
  current_database() as db, inet_client_addr() is not null as tcp,
  current_user::regrole::oid::bigint::text as oid,
  (select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),
    (select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') from pg_control_system()) as target`;

function plan(template, manifest) {
  const replacements = {
    TARGET: manifest.targetSha256, REGISTRAR_OID: manifest.registrarOid,
    OBSERVER_BINDING: manifest.observerBindingSha256, EXPIRES_AT: manifest.expiresAt,
  };
  const rendered = template.toString("utf8").replace(/@([A-Z_]+)@/gu, (_, k) => {
    must(Object.hasOwn(replacements,k));
    return String(replacements[k]);
  });
  must(sha(rendered)===manifest.programSha256 && /\ncommit;\s*$/u.test(rendered));
  const parts=rendered.replace(/\ncommit;\s*$/u,"").split(anchor);
  must(parts.length===2);
  const phases=[parts[0]+helper,bind,drop+anchor+parts[1],"commit"];
  must(phases.every((phase,i)=>sha(phase)===[manifest.frontSha256,manifest.bindSha256,
    manifest.tailSha256,manifest.commitSha256][i]));
  return phases;
}

/** Never use with live credentials. fixture is injected by disposable test
 * infrastructure, not a web request. The case must provide a sacrificial
 * approved/pinned PostgreSQL pg.Client. Open exactly one client, and keep it
 * for the probe and every transaction phase. Real protected host is absent. */
export async function runDisposableObserverTransaction(input, fixture) {
  must(input && Object.keys(input).sort().join(",")===inputKeys.join(","));
  must(fixture?.mode==="ONLY_DISPOSABLE_SCRAM_FIXTURE" &&
    fixture.registration?.transportBindingSha256===input.policy?.transportBindingSha256 &&
    fixture.registration?.secretProviderBindingSha256===input.policy?.secretProviderBindingSha256 &&
    typeof fixture.open==="function" && typeof fixture.consumeOnce==="function" &&
    typeof fixture.takeFixtureVerifier==="function" && typeof fixture.now==="function");
  const now=fixture.now();
  const result=verifyCandidate({...input,now});
  const manifest=describeCandidate({...input,now});
  const [front,bound,tail,commit]=plan(input.template,manifest);
  const expectedClaim=Object.freeze({
    installTicketId:manifest.installTicketId, approvedRunSha256:manifest.approvedRunSha256,
    nativeApprovalSha256:manifest.nativeApprovalSha256, originalManifestSha256:manifest.originalManifestSha256,
    actionManifestSha256:result.actionManifestSha256,
  });
  const outcomeUnknown=()=>Object.freeze({status:"OUTCOME_UNKNOWN_READ_ONLY_RECONCILE",actionManifestSha256:result.actionManifestSha256});
  let client;
  let attemptedClaim=false;
  let opened=false;
  try {
    client=await fixture.open();
    must(typeof client?.query==="function" && typeof client?.end==="function");
    const state=await client.query(probe);
    const actual=state?.rows?.[0];
    must(state?.rows?.length===1 && actual.marker==="isolated-only" &&
      actual.log_parameter_max_length==="0" && actual.log_parameter_max_length_on_error==="0" &&
      actual.login==="postgres" && actual.effective==="postgres" && actual.role==="none" &&
      actual.db==="postgres" && actual.tcp===true && actual.oid===String(manifest.registrarOid) &&
      actual.target===manifest.targetSha256);
    assertTime(manifest.expiresAt,fixture.now());
    attemptedClaim=true;
    const claimed=await fixture.consumeOnce(expectedClaim);
    if (!matches(claimed,{...expectedClaim,state:"CONSUMED_NOW"})) return outcomeUnknown();
    assertTime(manifest.expiresAt,fixture.now());
    opened=true; // begin may execute even if the driver loses acknowledgement.
    await client.query(front);
    assertTime(manifest.expiresAt,fixture.now());
    // Only synthetic fixture materials are accepted by this non-production runner.
    const credential=await fixture.takeFixtureVerifier({
      bindingSha256:manifest.secretProviderBindingSha256,
      actionManifestSha256:result.actionManifestSha256,
    });
    must(credential?.mode==="SYNTHETIC_DISPOSABLE" &&
      credential.bindingSha256===manifest.secretProviderBindingSha256 &&
      typeof credential.verifier==="string" &&
      /^SCRAM-SHA-256[$]4096:[A-Za-z0-9+/]{22}==[$][A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$/u.test(credential.verifier));
    assertTime(manifest.expiresAt,fixture.now());
    await client.query(bound,[credential.verifier]); // extended query; never concatenate the verifier.
    await client.query(tail);
    assertTime(manifest.expiresAt,fixture.now());
    await client.query(commit);
    opened=false;
    return Object.freeze({status:"FIXTURE_SUBMITTED_AWAIT_READBACK",actionManifestSha256:result.actionManifestSha256});
  } catch {
    if (opened && client) try { await client.query("rollback"); } catch { /* no retries */ }
    if (attemptedClaim) return outcomeUnknown();
    throw fail();
  } finally {
    if (client && typeof client.end==="function") try { await client.end(); } catch { /* no raw driver errors */ }
  }
}
