/** Generic SQL renderer. This does not authenticate GitHub/DB or dispatch.
 * Invoke ONLY inside the previously validated native protected import
 * transaction, after existing lock, exact old stage identity/OID, target,
 * catalog and empty-baseline guards. No credentials or live project pins. */
import { createHash } from "node:crypto";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const HEX = /^[a-f0-9]{64}$/u,
  COMMIT = /^[a-f0-9]{40}$/u;
const need = (v, m) => {
  if (!v) throw Error("CHUNKED_RECOVERY_" + m);
};
const q = (s) => "'" + String(s).replaceAll("'", "''") + "'";
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const doc = (x) => q(JSON.stringify(x)) + "::jsonb";
export function renderChunkedRecovery({
  pack,
  manifest,
  native,
  ddl,
  derivatives,
}) {
  need(
    manifest.representation === "CHUNKED" &&
      HEX.test(manifest.oldStageManifestSha256) &&
      HEX.test(manifest.canonicalSeedSha256) &&
      HEX.test(manifest.replaySha256) &&
      HEX.test(manifest.dataSha256) &&
      HEX.test(manifest.targetSha256) &&
      HEX.test(manifest.releaseManifestSha256) &&
      COMMIT.test(manifest.reviewedCommit) &&
      HEX.test(native.authorizationManifestSha256) &&
      int(native.runId, 1, Number.MAX_SAFE_INTEGER) &&
      int(native.reviewerId, 1, Number.MAX_SAFE_INTEGER) &&
      typeof manifest.expiresAt === "string" &&
      Number.isFinite(Date.parse(manifest.expiresAt)) &&
      new Date(manifest.expiresAt).toISOString() === manifest.expiresAt &&
      Date.parse(manifest.expiresAt) > Date.now(),
    "MANIFEST",
  );
  const table =
    "world_v2.season1_dual_admin_stage_" +
    manifest.oldStageManifestSha256.slice(0, 24);
  for (const name of [
    "chunkSchema",
    "compactSchema",
    "inventoryPreactivationGuard",
    "legacyPublicationGuard",
  ]) {
    need(
      typeof ddl[name] === "string" &&
        HEX.test(manifest.ddlSha256[name]) &&
        sha(ddl[name]) === manifest.ddlSha256[name],
      "DDL_HASH",
    );
  }
  // Existing protected package verifier already proves official raw artifact
  // hash, canonical source fingerprint and exact data keys. Recheck the
  // byte-level quantities used to derive this chunk representation.
  const seed = Buffer.from(pack.seed, "utf8"),
    jsonl = Buffer.from(pack.jsonl, "utf8");
  const identity = JSON.parse(pack.seed);
  need(
    identity.worldId === manifest.worldId &&
      identity.seedId === manifest.seedId &&
      sha(seed) === manifest.canonicalSeedSha256 &&
      "sha256:" +
        createHash("sha256").update("SHA-256\n").update(seed).digest("hex") ===
        manifest.seedFingerprint &&
      sha(pack.replay) === manifest.replaySha256 &&
      sha(jsonl) === manifest.dataSha256 &&
      seed.length === manifest.canonicalBytes &&
      jsonl.length === manifest.jsonlBytes &&
      int(manifest.chunkBytes, 1, 2 * 1024 * 1024) &&
      int(manifest.sourceRecordCount, 1, 10000) &&
      pack.jsonl.endsWith("\n") &&
      pack.jsonl.slice(0, -1).split("\n").length === manifest.sourceRecordCount,
    "PACKAGE",
  );
  const expected = [],
    seedExpected = [];
  for (const [kind, bytes] of [
    ["seed", seed],
    ["jsonl", jsonl],
  ]) {
    for (
      let i = 0, ord = 0;
      i < bytes.length;
      i += manifest.chunkBytes, ord++
    ) {
      const part = bytes.subarray(i, i + manifest.chunkBytes),
        p = [ord, part.length, sha(part)];
      expected.push(`(${q(kind)},${ord},${part.length},${q(p[2])})`);
      if (kind === "seed") seedExpected.push(p);
    }
  }
  need(
    seedExpected.length === manifest.seedChunkCount &&
      expected.length === manifest.totalStageChunkCount &&
      int(seedExpected.length, 1, 128),
    "CHUNKS",
  );
  const derive = [
    [
      "INVENTORY_BATCH_IDS",
      "inventory",
      (p) => p.batchIds.map((x) => [x]),
      "opening_inventory_batch_index",
      "batch_id",
      "(j.value)->>0",
    ],
    [
      "SOCIAL_REGISTRATION",
      "social",
      (p) => p.countryIds.map((x) => [x, p.sourceId, p.sourcePayloadHash]),
      "opening_social_registration_index",
      "country_id,source_id,source_payload_hash",
      "(j.value)->>0,(j.value)->>1,(j.value)->>2",
    ],
    [
      "FINANCE_COUNTRY_IDENTITY",
      "finance",
      (p) =>
        p.countries.map((x) => [x.countryId, x.governmentEntityId, x.currency]),
      "opening_finance_identity_index",
      "country_id,government_entity_id,currency",
      "(j.value)->>0,(j.value)->>1,(j.value)->>2",
    ],
  ];
  const derivativeSql = [],
    derivativeChecks = [];
  for (const [kind, name, extract, rel, fields, projection] of derive) {
    const raw = derivatives[name],
      p = JSON.parse(raw),
      rows = extract(p),
      pin = manifest.derivativePins[kind];
    need(
      typeof raw === "string" &&
        Buffer.byteLength(raw) <= 2 * 1024 * 1024 &&
        HEX.test(pin.sha256) &&
        sha(raw) === pin.sha256 &&
        rows.length === pin.count &&
        p.worldId === manifest.worldId &&
        p.seedId === manifest.seedId &&
        p.canonicalSha256 === manifest.canonicalSeedSha256 &&
        p.replaySha256 === manifest.replaySha256 &&
        new Set(rows.map((x) => JSON.stringify(x))).size === rows.length &&
        rows.every((x) =>
          x.every((v) => typeof v === "string" && v.length > 0),
        ),
      "DERIVATIVE_PIN",
    );
    derivativeSql.push(`insert into world_v2.opening_seed_derivative_manifest(world_id,kind,canonical_sha256,derivative_sha256,record_count,derivative_payload,expected_rows)
      values(${q(manifest.worldId)},${q(kind)},${q(manifest.canonicalSeedSha256)},${q(pin.sha256)},${pin.count},${q(raw)},${doc(rows)});
      insert into world_v2.${rel}(world_id,${fields}) select ${q(manifest.worldId)},${projection}
      from world_v2.opening_seed_derivative_manifest d cross join lateral jsonb_array_elements(d.expected_rows) j(value)
      where d.world_id=${q(manifest.worldId)} and d.kind=${q(kind)};`);
    derivativeChecks.push(
      `(select count(*) from world_v2.${rel} where world_id=${q(manifest.worldId)})<>${pin.count}`,
    );
  }
  const w = q(manifest.worldId),
    sid = q(manifest.seedId),
    fp = q(manifest.seedFingerprint),
    auth = q(native.authorizationManifestSha256),
    release = q(manifest.releaseManifestSha256),
    batch = q("DUALADMIN_" + native.authorizationManifestSha256.toUpperCase());
  return `
set local standard_conforming_strings=on;
do $fixed_chunks$ begin
 if exists(select from (values ${expected.join(",")}) e(kind,ordinal,len,digest)
   full join ${table} s using(kind,ordinal)
   where e.kind is null or s.kind is null or s.manifest_sha256 is distinct from ${q(manifest.oldStageManifestSha256)}
    or octet_length(s.content) is distinct from e.len or s.chunk_sha256 is distinct from e.digest
    or encode(sha256(s.content),'hex') is distinct from e.digest)
 then raise exception 'CHUNKED_RECOVERY_STAGE_DIGEST'; end if;
end $fixed_chunks$;
${ddl.chunkSchema}
${ddl.compactSchema}
${ddl.inventoryPreactivationGuard}
${ddl.legacyPublicationGuard}
insert into world_v2.world_head(world_id,world_version,event_sequence) values(${w},0,0);
insert into world_v2.opening_seed(world_id,seed_id,opening_world_version,replay_binding,canonical_payload,seed_fingerprint,bootstrapped_at_real,payload_storage)
values(${w},${sid},0,${q(pack.replay)},null,${fp},clock_timestamp(),'CHUNKED');
insert into world_v2.opening_seed_payload_manifest(world_id,seed_fingerprint,canonical_sha256,replay_sha256,canonical_bytes,chunk_count,expected_chunks,authorization_manifest_sha256,release_manifest_sha256,native_run_id)
values(${w},${fp},${q(manifest.canonicalSeedSha256)},${q(manifest.replaySha256)},${manifest.canonicalBytes},${manifest.seedChunkCount},${doc(seedExpected)},${auth},${release},${native.runId});
insert into world_v2.opening_seed_payload_chunk(world_id,ordinal,content,chunk_sha256)
select ${w},ordinal,content,chunk_sha256 from ${table} where kind='seed';
${derivativeSql.join("\n")}
insert into world_v2.opening_seed_simulation_source(world_id,seed_fingerprint,authorization_reference,release_manifest_sha256,authorization_manifest_sha256,target_sha256,native_run_id,approval_actor_id,reviewed_os_commit,rows_jsonl)
select ${w},${fp},${batch},${release},${auth},${q(manifest.targetSha256)},${native.runId},${native.reviewerId},${q(manifest.reviewedCommit)},convert_from(string_agg(content,''::bytea order by ordinal),'UTF8')
from ${table} where kind='jsonl';
do $chunked_final$ begin
 if not exists(select from world_v2.opening_seed s join world_v2.opening_seed_payload_manifest m using(world_id,seed_fingerprint)
  where s.world_id=${w} and s.seed_id=${sid} and s.payload_storage='CHUNKED' and s.canonical_payload is null
  and m.canonical_sha256=${q(manifest.canonicalSeedSha256)} and m.canonical_bytes=${manifest.canonicalBytes}
  and m.authorization_manifest_sha256=${auth} and m.native_run_id=${native.runId})
 or (select count(*) from world_v2.opening_seed_payload_chunk where world_id=${w})<>${manifest.seedChunkCount}
 or (select sum(octet_length(content)) from world_v2.opening_seed_payload_chunk where world_id=${w})<>${manifest.canonicalBytes}
 or exists(select from (select ordinal,chunk_sha256,octet_length(content) len from ${table} where kind='seed') a
   full join (select ordinal,chunk_sha256,octet_length(content) len from world_v2.opening_seed_payload_chunk where world_id=${w}) b using(ordinal)
   where a.ordinal is null or b.ordinal is null or a.len is distinct from b.len or a.chunk_sha256 is distinct from b.chunk_sha256)
 or not exists(select from world_v2.opening_seed_simulation_source s where s.world_id=${w} and s.authorization_reference=${batch}
   and encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')=${q(manifest.dataSha256)})
 or ${derivativeChecks.join(" or ")}
 or clock_timestamp()>=${q(manifest.expiresAt)}::timestamptz
 then raise exception 'CHUNKED_RECOVERY_FINAL_MISMATCH'; end if;
end $chunked_final$;
-- The caller must recheck authorization expiry, then DROP only the locked
-- original stage, and COMMIT once. Independent server readback follows.
`;
}
