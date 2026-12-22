/** Protected wrapper only: the existing caller retains native authorizer,
 * lock/catalog/OID checks and the single transaction. Generic reviewed source
 * vendored from World #263 d77732f4. No production credentials or new principals. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { renderChunkedRecovery } from "./chunked-recovery/renderer.mjs";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const names = [
  "chunkSchema",
  "compactSchema",
  "inventoryPreactivationGuard",
  "legacyPublicationGuard",
];
const ddl = Object.fromEntries(
  names.map((n) => [
    n,
    readFileSync(
      new URL("./chunked-recovery/" + n + ".sql", import.meta.url),
      "utf8",
    ),
  ]),
);
const exact = (condition, message) => {
  if (!condition) throw Error("CHUNKED_PROTECTED_" + message);
};
const norm = (x) =>
  Array.isArray(x)
    ? x.map(norm)
    : x && typeof x === "object"
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, norm(x[k])]),
        )
      : x;
const canon = (x) => JSON.stringify(norm(x));
const pin = Object.freeze({
  INVENTORY_BATCH_IDS: {
    count: 863,
    rowsSha256:
      "bb5cb2bdfc0b5f9968f40d39d462b636abe39f6cd5dba20c811119c195e1ee5e",
    pgSha256:
      "50f08a0836e5cd51cf74c5f98bd50b658a45cdb5d25255480548f04127665072",
  },
  SOCIAL_REGISTRATION: {
    count: 70,
    rowsSha256:
      "c6f551e1639474dbd381ed5d33b9c1ee6fe3bd7e501d7ce639e9742080007dd6",
    pgSha256:
      "00c4091b5b57892697283aa44d7a2365120ce91fc7c570e7ba5e4c6de785efe8",
  },
  FINANCE_COUNTRY_IDENTITY: {
    count: 70,
    rowsSha256:
      "eae2b3aed1837d659bb5b4152b8b5215586dc918dcda5debc0b8102ebd562e1e",
    pgSha256:
      "8c9ce4b19de3c5b4839d1effe5e3025c877ed5ffce99a0a6c58c357c0641bea0",
  },
});
export function deriveProtectedCompacts(pack) {
  const root = JSON.parse(pack.seed);
  const unique = (a, label) => {
    exact(a.length === 1, label);
    return a[0];
  };
  const source = (ver) =>
    unique(
      root.sources.filter(
        (s) =>
          s.canonicalPayload.includes(ver) &&
          JSON.parse(s.canonicalPayload).schemaVersion === ver,
      ),
      "SOURCE",
    );
  const financial = source("adopted-financial-opening-source-v2"),
    operating = source("postwar-operating-genesis-seed-source-v1");
  for (const s of [financial, operating])
    exact(
      s.payloadHash ===
        "sha256:" + sha('SHA-256\n{"payload":' + s.canonicalPayload + "}"),
      "SOURCE_HASH",
    );
  const f = JSON.parse(financial.canonicalPayload),
    o = JSON.parse(operating.canonicalPayload);
  const doc = unique(
    o.carrier.documents.filter(
      (x) => x.documentId === "POSTWAR_FINANCIAL_OFFICE_ORIGINALS",
    ),
    "DOC",
  );
  exact(sha(doc.bytes) === doc.sha256, "DOC_SHA");
  const original = JSON.parse(doc.bytes);
  exact(
    original.financialSourceId === financial.sourceId &&
      original.financialSourcePayloadHash === financial.payloadHash,
    "DOC_PROVENANCE",
  );
  const roster = new Map(
    f.assembly.countries.map((x) => [x.countryId, x.roster]),
  );
  const currencies = new Map(
    original.contract.countries.map((x) => [x.countryId, x.localCurrency]),
  );
  const countryIds = o.carrier.socialEmployment.countries
    .map((x) => x.countryId)
    .sort();
  exact(
    countryIds.length === 70 &&
      new Set(countryIds).size === 70 &&
      roster.size === 70 &&
      currencies.size === 70 &&
      countryIds.every(
        (c, i) =>
          c === "COUNTRY_" + String(i + 1).padStart(2, "0") &&
          roster.has(c) &&
          currencies.has(c),
      ),
    "ROSTER",
  );
  const batchIds = [
    ...new Set(root.inventoryEntries.map((x) => x.account.batchId)),
  ].sort();
  exact(batchIds.length === root.inventoryEntries.length, "INVENTORY");
  const countries = countryIds.map((c) => ({
    countryId: c,
    governmentEntityId: roster.get(c).government,
    currency: currencies.get(c),
  }));
  const base = {
    worldId: root.worldId,
    seedId: root.seedId,
    canonicalSha256: sha(pack.seed),
    replaySha256: sha(pack.replay),
  };
  const derivatives = {
    inventory: canon({ ...base, batchIds }),
    social: canon({
      ...base,
      countryIds,
      sourceId: operating.sourceId,
      sourcePayloadHash: operating.payloadHash,
    }),
    finance: canon({ ...base, countries }),
  };
  const rows = {
    INVENTORY_BATCH_IDS: batchIds.map((x) => [x]),
    SOCIAL_REGISTRATION: countryIds.map((x) => [
      x,
      operating.sourceId,
      operating.payloadHash,
    ]),
    FINANCE_COUNTRY_IDENTITY: countries.map((x) => [
      x.countryId,
      x.governmentEntityId,
      x.currency,
    ]),
  };
  for (const [kind, v] of Object.entries(rows))
    exact(
      v.length === pin[kind].count &&
        sha(JSON.stringify(v)) === pin[kind].rowsSha256,
      "EXPECTED_DERIVATIVES",
    );
  return { derivatives, rows };
}

const legacyOwners = Object.freeze([
  ["finance_budget_policy_original", "world_v2_finance_budget_source_owner"],
  ["postwar_office_projection_document", "world_v2_postwar_projection_owner"],
  ["social_operating_source_registration", "world_v2_social_source_owner"],
]);
const originalOwnerNames = legacyOwners
  .map(([_, role]) => "'" + role + "'::regrole")
  .join(",");
const mapping = legacyOwners
  .map(
    ([table, role]) =>
      "('world_v2." + table + "'::regclass,'" + role + "'::regrole)",
  )
  .join(",");
const ownerGraphSql = `select coalesce(jsonb_agg(jsonb_build_array(roleid,member,grantor,admin_option,set_option,inherit_option) order by roleid,member,grantor),'[]'::jsonb)
 from pg_auth_members where roleid in (${originalOwnerNames}) or member in (${originalOwnerNames})`;
const legacyGuardGrantSql = `
do $legacy_acl_before$ begin
 if session_user <> 'postgres' or current_user<>session_user or current_setting('role')<>'none'
 or exists(select from (values ${mapping}) x(rel,owner)
 join pg_class c on c.oid=x.rel join pg_roles r on r.oid=x.owner
 where c.relowner<>x.owner or c.relkind<>'r' or c.relispartition or c.relhassubclass or c.relacl is null
 or r.rolcanlogin or r.rolsuper or r.rolcreaterole or r.rolcreatedb or r.rolbypassrls or r.rolreplication
 or pg_has_role('postgres',x.owner,'SET') or pg_has_role('postgres',x.owner,'USAGE')
 or has_table_privilege('postgres',x.rel,'TRIGGER')
 or (select count(*) from pg_auth_members where roleid=x.owner and member='postgres'::regrole)<>1
 or not exists(select from pg_auth_members where roleid=x.owner and member='postgres'::regrole and grantor='supabase_admin'::regrole and admin_option and not set_option and not inherit_option))
 then raise exception 'CHUNKED_LEGACY_TRIGGER_BASELINE'; end if;
end $legacy_acl_before$;
create temp table chunked_legacy_acl_snapshot on commit drop as
 select x.rel::oid as rel,x.owner::oid as owner,c.relacl,(${ownerGraphSql}) as edges
 from (values ${mapping}) x(rel,owner) join pg_class c on c.oid=x.rel;
${legacyOwners
  .map(
    ([
      table,
      role,
    ]) => `grant ${role} to postgres with admin false, inherit false, set true granted by postgres;
set local role ${role}; grant trigger on world_v2.${table} to postgres; reset role;`,
  )
  .join("\n")}
do $legacy_acl_granted$ begin
 if exists(select from (values ${mapping}) x(rel,owner) where not has_table_privilege('postgres',x.rel,'TRIGGER')
 or (select count(*) from pg_auth_members where roleid=x.owner and member='postgres'::regrole)<>2
 or not exists(select from pg_auth_members where roleid=x.owner and member='postgres'::regrole and grantor='postgres'::regrole and not admin_option and set_option and not inherit_option))
 then raise exception 'CHUNKED_LEGACY_TRIGGER_GRANT'; end if;
end $legacy_acl_granted$;
`;
const legacyGuardRevokeSql = `
${legacyOwners
  .map(
    ([
      table,
      role,
    ]) => `set local role ${role}; revoke trigger on world_v2.${table} from postgres; reset role;
revoke ${role} from postgres granted by postgres;`,
  )
  .join("\n")}
do $legacy_acl_after$ begin
 if (select count(*) from pg_temp.chunked_legacy_acl_snapshot)<>3
 or exists(select from pg_temp.chunked_legacy_acl_snapshot s join pg_class c on c.oid=s.rel
 where c.relowner<>s.owner or c.relacl is distinct from s.relacl or s.edges is distinct from (${ownerGraphSql})
 or pg_has_role('postgres',s.owner,'SET') or pg_has_role('postgres',s.owner,'USAGE')
 or has_table_privilege('postgres',s.rel,'TRIGGER'))
 or (select count(*) from pg_trigger t join pg_temp.chunked_legacy_acl_snapshot s on s.rel=t.tgrelid
 where t.tgname in ('aa_chunked_projection_preactivation_guard','aa_chunked_finance_policy_preactivation_guard','aa_chunked_social_registration_preactivation_guard')
 and t.tgfoid='world_v2.reject_unconverted_chunked_publication()'::regprocedure and t.tgenabled='O' and not t.tgisinternal)<>3
 then raise exception 'CHUNKED_LEGACY_ACL_NOT_RESTORED'; end if;
end $legacy_acl_after$;
`;

export function chunkedRecoveryPin() {
  return {
    representation: "CHUNKED",
    legacyTriggerGrantSha256: sha(legacyGuardGrantSql),
    legacyTriggerRevokeSha256: sha(legacyGuardRevokeSql),
    schemaSha256: Object.fromEntries(names.map((n) => [n, sha(ddl[n])])),
    rendererSha256: sha(
      readFileSync(new URL("./chunked-recovery/renderer.mjs", import.meta.url)),
    ),
    derivationSha256: sha(deriveProtectedCompacts.toString()),
    protectedWrapperSha256: sha(renderProtectedChunkedRecovery.toString()),
    readbackSha256: sha(chunkedReadbackPredicate.toString()),
    rowPins: Object.fromEntries(
      Object.entries(pin).map(([kind, v]) => [
        kind,
        { ...v, count: String(v.count) },
      ]),
    ),
    expectedSeedTupleSha256:
      "f8a4f5d536a1ee10bf959688c4d7931e6ef407ac08e75b9dffba62db8c69232c",
  };
}
export function renderProtectedChunkedRecovery({
  pack,
  manifest,
  id,
  os,
  stageManifest,
  chunkBytes,
  fixed,
  recovery,
}) {
  exact(
    canon(manifest.recoveryChunked) === canon(chunkedRecoveryPin()),
    "MANIFEST",
  );
  const { derivatives, rows } = deriveProtectedCompacts(pack);
  const derivativePins = Object.fromEntries(
    [
      ["INVENTORY_BATCH_IDS", "inventory"],
      ["SOCIAL_REGISTRATION", "social"],
      ["FINANCE_COUNTRY_IDENTITY", "finance"],
    ].map(([k, n]) => [
      k,
      { count: rows[k].length, sha256: sha(derivatives[n]) },
    ]),
  );
  return (
    legacyGuardGrantSql +
    renderChunkedRecovery({
      pack,
      ddl,
      derivatives,
      manifest: {
        representation: "CHUNKED",
        oldStageManifestSha256: stageManifest,
        canonicalSeedSha256: recovery.seedSha256,
        replaySha256: recovery.replaySha256,
        dataSha256: fixed.data,
        targetSha256: manifest.target,
        releaseManifestSha256: manifest.releaseManifestSha256,
        reviewedCommit: manifest.osCommit,
        expiresAt: manifest.expiresAt,
        worldId: fixed.worldId,
        seedId: fixed.seedId,
        seedFingerprint: fixed.seedFingerprint,
        canonicalBytes: 125315740,
        jsonlBytes: 2255861,
        chunkBytes,
        sourceRecordCount: 490,
        seedChunkCount: recovery.seedChunks,
        totalStageChunkCount: recovery.seedChunks + recovery.jsonlChunks,
        ddlSha256: manifest.recoveryChunked.schemaSha256,
        derivativePins,
      },
      native: {
        authorizationManifestSha256: id,
        runId: os.run.id,
        reviewerId: fixed.reviewerId,
      },
    }) +
    legacyGuardRevokeSql +
    `
do $chunked_acl$ begin
 if not exists(select from pg_roles where rolname='postgres' and rolbypassrls and not rolsuper)
 or exists(select from pg_class c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
  where c.oid in ('world_v2.opening_seed_payload_manifest'::regclass,'world_v2.opening_seed_payload_chunk'::regclass,'world_v2.opening_seed_derivative_manifest'::regclass,'world_v2.opening_inventory_batch_index'::regclass,'world_v2.opening_social_registration_index'::regclass,'world_v2.opening_finance_identity_index'::regclass)
  and (a.grantee<>c.relowner or c.relowner<>'postgres'::regrole or not c.relrowsecurity or not c.relforcerowsecurity))
 or exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.oid in ('world_v2.guard_opening_seed_payload_manifest()'::regprocedure,'world_v2.guard_opening_seed_payload_chunk()'::regprocedure,'world_v2.guard_opening_seed_derivative_manifest()'::regprocedure,'world_v2.guard_opening_seed_derivative_row()'::regprocedure,'world_v2.reject_unconverted_chunked_inventory_posting()'::regprocedure,'world_v2.reject_unconverted_chunked_publication()'::regprocedure)
  and (a.grantee<>p.proowner or p.proowner<>'postgres'::regrole))
 or (select count(*) from pg_proc where oid in ('world_v2.reject_unconverted_chunked_inventory_posting()'::regprocedure,'world_v2.reject_unconverted_chunked_publication()'::regprocedure) and prosecdef and proowner='postgres'::regrole)<>2
 then raise exception 'CHUNKED_PROTECTED_ACL'; end if;
end $chunked_acl$;
`
  );
}

/** Verify the public artifact-derived tuple/index pins without server-side
 * assembling 125MB. All flags must be true before the reader receipt. */
export function chunkedReadbackPredicate({ manifest, id, fixed, recovery }) {
  exact(
    canon(manifest.recoveryChunked) === canon(chunkedRecoveryPin()),
    "READBACK_MANIFEST",
  );
  const w = "'" + fixed.worldId + "'";
  const m = manifest.recoveryChunked;
  const queryIndex = (kind, table, cols, order) => `
 exists(select from world_v2.opening_seed_derivative_manifest d
 where d.world_id=${w} and d.kind='${kind}' and d.canonical_sha256='${recovery.seedSha256}'
 and d.record_count=${m.rowPins[kind].count}
 and d.derivative_sha256=encode(sha256(convert_to(d.derivative_payload,'UTF8')),'hex')
 and d.expected_rows=(select jsonb_agg(jsonb_build_array(${cols}) order by ${order} collate "C") from world_v2.${table} where world_id=${w})
 and encode(sha256(convert_to(d.expected_rows::text,'UTF8')),'hex')='${m.rowPins[kind].pgSha256}')
 `;
  return `(select count(*) from world_v2.world_head)=1 and (select count(*) from world_v2.opening_seed)=1
 and exists(select from world_v2.opening_seed s join world_v2.opening_seed_payload_manifest m using(world_id,seed_fingerprint)
 where s.world_id=${w} and s.payload_storage='CHUNKED' and s.canonical_payload is null and s.seed_id='${fixed.seedId}' and s.seed_fingerprint='${fixed.seedFingerprint}' and s.opening_world_version=0
 and m.authorization_manifest_sha256='${id}' and m.release_manifest_sha256='${manifest.releaseManifestSha256}' and m.canonical_sha256='${recovery.seedSha256}' and m.replay_sha256='${recovery.replaySha256}' and encode(sha256(convert_to(s.replay_binding,'UTF8')),'hex')=m.replay_sha256 and m.native_run_id=(select native_run_id from world_v2.opening_seed_simulation_source where world_id=${w})
 and m.canonical_bytes=125315740 and m.chunk_count=60 and encode(sha256(convert_to(replace(m.expected_chunks::text,' ',''),'UTF8')),'hex')='${m.expectedSeedTupleSha256}'
 and (select count(*) from world_v2.opening_seed_payload_chunk c where c.world_id=${w})=60
 and not exists(select from jsonb_array_elements(m.expected_chunks) e full join
 (select ordinal,octet_length(content) len,encode(sha256(content),'hex') digest,chunk_sha256 from world_v2.opening_seed_payload_chunk where world_id=${w}) c
 on (e.value->>0)::int=c.ordinal where e.value is null or c.ordinal is null or (e.value->>1)::int is distinct from c.len or e.value->>2 is distinct from c.digest or c.chunk_sha256 is distinct from c.digest))
 and ${queryIndex("INVENTORY_BATCH_IDS", "opening_inventory_batch_index", "batch_id", "batch_id")}
 and ${queryIndex("SOCIAL_REGISTRATION", "opening_social_registration_index", "country_id,source_id,source_payload_hash", "country_id")}
 and ${queryIndex("FINANCE_COUNTRY_IDENTITY", "opening_finance_identity_index", "country_id,government_entity_id,currency", "country_id")}`;
}
