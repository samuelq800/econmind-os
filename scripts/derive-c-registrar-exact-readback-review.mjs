// Offline exact source derivation and disposable verification only.
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const [industryPath, compactPath, rentPath, pglitePath, outPath] =
  process.argv.slice(2);
assert.ok(industryPath && compactPath && rentPath && pglitePath && outPath);
assert.ok(!process.env.SUPABASE_ACCESS_TOKEN);
const { PGlite } = await import(
  pathToFileURL(fs.realpathSync(pglitePath)).href
);
const sha = (x) => createHash("sha256").update(x).digest("hex");
const load = (f, h) => {
  const b = fs.readFileSync(f);
  assert.equal(sha(b), h);
  return JSON.parse(b);
};
const ind = load(
  industryPath,
  "53f233e12a9398bd6b54fb85b0c19046ed76a864fcc369d1ea42b4a9fb06af9b",
);
const comp = load(
  compactPath,
  "9eb6da44919dd7561de63346f403458d2b0c4e7249581a8b9183e4963edb4c16",
);
const rent = load(
  rentPath,
  "2bb1999d9c2f67277d0252237887a73227fc60909d2883d2eb642e6811c7bf02",
);
const orig = Object.fromEntries(
  Object.entries(ind.originals).map(([k, v]) => [k, JSON.parse(v)]),
);
const facilities = new Map(orig.facilities.map((x) => [x.id, x]));
const recipes = new Map(orig.recipes.map((x) => [x.id, x]));
const expected = [],
  deposits = [];
for (const row of comp.rows) {
  const cap = JSON.parse(row.capsule_text);
  assert.equal(cap.countryId, row.country_id);
  for (const f of cap.facilityMappings) {
    const facility = facilities.get(f.facilityId),
      recipe = recipes.get(f.recipeId);
    assert.ok(facility && recipe);
    const vals = [
      facility,
      recipe,
      orig["production-plans"].filter(
        (x) =>
          x.countryId === cap.sourceCountryId &&
          x.commodityId === f.commodityId,
      ),
      orig["technology-proposals"].filter(
        (x) => x.countryId === cap.sourceCountryId && x.scope === f.commodityId,
      ),
      orig["license-proposals"].filter(
        (x) =>
          x.countryId === cap.sourceCountryId &&
          x.id === facility.licenseIdProposal,
      ),
      orig["commodity-catalog"],
      f.normalizedRegionId,
      cap.roster.operator,
      cap.roster.bank,
      "PINNED_SOURCE_ORIGINALS_NOT_OPERATION_APPROVAL",
    ];
    expected.push({ country: row.country_id, id: f.facilityId, value: vals });
  }
  for (const d of cap.depositPairs)
    deposits.push({
      country: row.country_id,
      id: d.kind,
      value: {
        asset: d.assetLeg.account,
        liability: d.liabilityLeg.account,
        amount: String(d.book.amount),
      },
    });
}
assert.equal(expected.length, 238);
assert.equal(deposits.length, 140);
assert.equal(rent.receipts.length, 70);
const db = new PGlite();
const hashes = async (rows, exp) => {
  const r = await db.query(
    `select v->>'country' as country,v->>'id' as id,encode(sha256(convert_to((${exp})::text,'UTF8')),'hex') as digest from jsonb_array_elements($1::jsonb) v`,
    [JSON.stringify(rows)],
  );
  return r.rows;
};
// Preserve the exact original JSON numeric lexical representation. JS parse/stringify
// normalizes 0.000 to 0; jsonb equality is unchanged but jsonb::text digest differs.
const rawIndustry = (
  await db.query(
    `
WITH source AS (SELECT $1::jsonb AS o),
caps AS (SELECT v->>'country_id' AS country,(v->>'capsule_text')::jsonb c FROM jsonb_array_elements($2::jsonb) v),
input AS (SELECT country,c,m FROM caps CROSS JOIN LATERAL jsonb_array_elements(c->'facilityMappings') m),
v AS (SELECT i.country,m->>'facilityId' AS id,
 jsonb_build_array(
 f,recipe,plans,technology,license,(o->>'commodity-catalog')::jsonb,
 m->>'normalizedRegionId',c->'roster'->>'operator',c->'roster'->>'bank',
 'PINNED_SOURCE_ORIGINALS_NOT_OPERATION_APPROVAL') AS body
 FROM input i CROSS JOIN source
 CROSS JOIN LATERAL (SELECT x f FROM jsonb_array_elements((o->>'facilities')::jsonb) x WHERE x->>'id'=m->>'facilityId') a
 CROSS JOIN LATERAL (SELECT x recipe FROM jsonb_array_elements((o->>'recipes')::jsonb) x WHERE x->>'id'=m->>'recipeId') b
 CROSS JOIN LATERAL (SELECT coalesce(jsonb_agg(x ORDER BY ord),'[]') plans FROM jsonb_array_elements((o->>'production-plans')::jsonb) WITH ORDINALITY z(x,ord) WHERE x->>'countryId'=c->>'sourceCountryId' AND x->>'commodityId'=m->>'commodityId') p
 CROSS JOIN LATERAL (SELECT coalesce(jsonb_agg(x ORDER BY ord),'[]') technology FROM jsonb_array_elements((o->>'technology-proposals')::jsonb) WITH ORDINALITY z(x,ord) WHERE x->>'countryId'=c->>'sourceCountryId' AND x->>'scope'=m->>'commodityId') t
 CROSS JOIN LATERAL (SELECT coalesce(jsonb_agg(x ORDER BY ord),'[]') license FROM jsonb_array_elements((o->>'license-proposals')::jsonb) WITH ORDINALITY z(x,ord) WHERE x->>'countryId'=c->>'sourceCountryId' AND x->>'id'=f->>'licenseIdProposal') l
)
SELECT country,id,encode(sha256(convert_to(body::text,'UTF8')),'hex') digest,
 jsonb_build_object('sourceFacility',body->0,'recipe',body->1,'productionPlans',body->2,'technologyProposals',body->3,'licenseProposals',body->4,'commodityCatalog',body->5,'locationId',body->6,'operatorId',body->7,'bankId',body->8,'dataNature',body->9)::text document_text
FROM v ORDER BY country COLLATE "C",id COLLATE "C"
`,
    [JSON.stringify(ind.originals), JSON.stringify(comp.rows)],
  )
).rows;
assert.equal(rawIndustry.length, 238);
const priorFac = await hashes(expected, "v->'value'");
const oldById = new Map(priorFac.map((x) => [x.id, x.digest]));
assert.ok(
  rawIndustry.some((x) => oldById.get(x.id) !== x.digest),
  "RAW_LEXICAL_PRECISION_MUST_BE_PRESERVED",
);
const fac = rawIndustry.map(({ country, id, digest }) => ({
  country,
  id,
  digest,
}));
const dep = await hashes(
  deposits,
  "jsonb_build_array(v->'value'->'asset',v->'value'->'liability',(v->'value'->>'amount')::numeric)",
);
const rr = await hashes(
  rent.receipts.map((x) => ({
    country: x.countryId,
    id: x.fingerprint,
    value: x,
  })),
  "v->'value'",
);
await db.close();
const q = (x) => "'" + x.replaceAll("'", "''") + "'";
const vals = (rows) =>
  rows.map((r) => `(${q(r.country)},${q(r.id)},${q(r.digest)})`).join(",\n");
const world = q(ind.worldId);
const fields = [
  "sourceFacility",
  "recipe",
  "productionPlans",
  "technologyProposals",
  "licenseProposals",
  "commodityCatalog",
  "locationId",
  "operatorId",
  "bankId",
  "dataNature",
];
const sql = `BEGIN READ ONLY;
WITH expected_f(country,id,digest) AS (VALUES ${vals(fac)}),
expected_d(country,id,digest) AS (VALUES ${vals(dep)}),
expected_r(country,id,digest) AS (VALUES ${vals(rr)}),
f AS (SELECT country_id AS country,facility_id AS id,encode(sha256(convert_to(jsonb_build_array(${fields.map((k) => `document_text::jsonb->'${k}'`).join(",")})::text,'UTF8')),'hex') AS digest,document_sha256=encode(sha256(convert_to(document_text,'UTF8')),'hex') AS self_hash FROM world_v2.postwar_industry_original WHERE world_id=${world}),
d AS (SELECT country_id AS country,kind AS id,encode(sha256(convert_to(jsonb_build_array(asset_account,liability_account,opening_amount)::text,'UTF8')),'hex') AS digest FROM world_v2.postwar_industry_deposit_original WHERE world_id=${world}),
r AS (SELECT country_id AS country,receipt_fingerprint AS id,encode(sha256(convert_to(receipt_bytes::jsonb::text,'UTF8')),'hex') AS digest,bundle_sha256='${sha(fs.readFileSync(rentPath))}' AS bundle_exact FROM world_v2.postwar_beneficial_rent_source WHERE world_id=${world})
SELECT current_setting('transaction_read_only')='on' AS read_only,(SELECT count(*) FROM f) AS facility_count,(SELECT count(*) FROM d) AS deposit_count,(SELECT count(*) FROM r) AS rent_count,
  NOT EXISTS((SELECT country,id,digest FROM expected_f EXCEPT ALL SELECT country,id,digest FROM f) UNION ALL (SELECT country,id,digest FROM f EXCEPT ALL SELECT country,id,digest FROM expected_f)) AND coalesce((SELECT bool_and(self_hash) FROM f),false) AS industry_exact,
  NOT EXISTS((SELECT country,id,digest FROM expected_d EXCEPT ALL SELECT country,id,digest FROM d) UNION ALL (SELECT country,id,digest FROM d EXCEPT ALL SELECT country,id,digest FROM expected_d)) AS deposit_exact,
  NOT EXISTS((SELECT country,id,digest FROM expected_r EXCEPT ALL SELECT country,id,digest FROM r) UNION ALL (SELECT country,id,digest FROM r EXCEPT ALL SELECT country,id,digest FROM expected_r)) AND coalesce((SELECT bool_and(bundle_exact) FROM r),false) AS rent_exact;
ROLLBACK;
`;
assert.equal(
  sha(sql),
  "48dc597289e269b162017b4ad0d5e560d2c4a86d62ab3c4b72059e2338245698",
);
fs.writeFileSync(outPath, sql, { flag: "wx" });
console.log({
  fac: fac.length,
  dep: dep.length,
  rent: rr.length,
  sha256: sha(sql),
  bytes: Buffer.byteLength(sql),
  classification: "READONLY_SOURCE_COMPARISON_NOT_EXECUTED",
});
const fdb = new PGlite();
await fdb.exec(
  `CREATE SCHEMA world_v2; CREATE TABLE world_v2.postwar_industry_original(world_id text,country_id text,facility_id text,document_text text,document_sha256 text); CREATE TABLE world_v2.postwar_industry_deposit_original(world_id text,country_id text,kind text,asset_account jsonb,liability_account jsonb,opening_amount numeric); CREATE TABLE world_v2.postwar_beneficial_rent_source(world_id text,country_id text,receipt_fingerprint text,receipt_bytes text,bundle_sha256 text);`,
);
const docs = rawIndustry.map((x) => ({
  country: x.country,
  id: x.id,
  text: x.document_text,
  hash: sha(x.document_text),
}));
await fdb.query(
  "INSERT INTO world_v2.postwar_industry_original SELECT $2,v->>'country',v->>'id',v->>'text',v->>'hash' FROM jsonb_array_elements($1::jsonb) v",
  [JSON.stringify(docs), ind.worldId],
);
await fdb.query(
  "INSERT INTO world_v2.postwar_industry_deposit_original SELECT $2,v->>'country',v->>'id',v->'value'->'asset',v->'value'->'liability',(v->'value'->>'amount')::numeric FROM jsonb_array_elements($1::jsonb) v",
  [JSON.stringify(deposits), ind.worldId],
);
await fdb.query(
  "INSERT INTO world_v2.postwar_beneficial_rent_source SELECT $2,v->>'countryId',v->>'fingerprint',v::text,$3 FROM jsonb_array_elements($1::jsonb) v",
  [JSON.stringify(rent.receipts), ind.worldId, sha(fs.readFileSync(rentPath))],
);
const check = async () => (await fdb.exec(sql))[1].rows[0];
const { splitCOriginalReadbackReview } =
  await import("./split-c-registrar-owner-readback-review.mjs");
const scoped = splitCOriginalReadbackReview(Buffer.from(sql));
await fdb.exec(
  "CREATE TABLE world_v2.postwar_industry_original_revocation(world_id text);CREATE TABLE world_v2.postwar_beneficial_rent_revocation(world_id text);CREATE ROLE world_v2_industry_source_owner NOLOGIN;CREATE ROLE world_v2_beneficial_rent_source_owner NOLOGIN;GRANT USAGE ON SCHEMA world_v2 TO world_v2_industry_source_owner,world_v2_beneficial_rent_source_owner;",
);
for (const [scope, rel, setting] of [
  ["industry", "postwar_industry_original", "econmind.industry_source_world"],
  [
    "industry",
    "postwar_industry_deposit_original",
    "econmind.industry_source_world",
  ],
  [
    "industry",
    "postwar_industry_original_revocation",
    "econmind.industry_source_world",
  ],
  [
    "beneficial_rent",
    "postwar_beneficial_rent_source",
    "econmind.beneficial_rent_world",
  ],
  [
    "beneficial_rent",
    "postwar_beneficial_rent_revocation",
    "econmind.beneficial_rent_world",
  ],
]) {
  const role = "world_v2_" + scope + "_source_owner";
  await fdb.exec(
    "ALTER TABLE world_v2." +
      rel +
      " ENABLE ROW LEVEL SECURITY;ALTER TABLE world_v2." +
      rel +
      " FORCE ROW LEVEL SECURITY;GRANT SELECT ON world_v2." +
      rel +
      " TO " +
      role +
      ";CREATE POLICY own_world ON world_v2." +
      rel +
      " FOR SELECT TO " +
      role +
      " USING(current_user='" +
      role +
      "' AND world_id=current_setting('" +
      setting +
      "',true));",
  );
}
const runScope = async (scope, role, setting, world) => {
  await fdb.exec("SET ROLE " + role);
  try {
    await fdb.query("select set_config($1,$2,false)", [setting, world]);
    const out = (await fdb.query(scoped[scope].query)).rows[0];
    return Object.fromEntries(
      Object.entries(out).map(([k, v]) => [
        k,
        k.endsWith("_count") ? Number(v) : v,
      ]),
    );
  } finally {
    await fdb.exec("RESET ROLE");
  }
};
const i = await runScope(
  "industry",
  "world_v2_industry_source_owner",
  "econmind.industry_source_world",
  ind.worldId,
);
const r = await runScope(
  "rent",
  "world_v2_beneficial_rent_source_owner",
  "econmind.beneficial_rent_world",
  ind.worldId,
);
assert.deepEqual(i, scoped.industry.expected);
assert.deepEqual(r, scoped.rent.expected);
const wrong = await runScope(
  "industry",
  "world_v2_industry_source_owner",
  "econmind.industry_source_world",
  "WRONG_WORLD",
);
assert.equal(wrong.valid_owner_context, false);
assert.equal(wrong.facility_count, 0);
assert.equal(wrong.industry_exact, false);
await assert.rejects(
  runScope(
    "rent",
    "world_v2_industry_source_owner",
    "econmind.industry_source_world",
    ind.worldId,
  ),
  /permission denied/i,
);
await fdb.query(
  "INSERT INTO world_v2.postwar_beneficial_rent_revocation VALUES($1)",
  [ind.worldId],
);
const revoked = await runScope(
  "rent",
  "world_v2_beneficial_rent_source_owner",
  "econmind.beneficial_rent_world",
  ind.worldId,
);
assert.equal(revoked.no_revocations, false);
await fdb.query(
  "DELETE FROM world_v2.postwar_beneficial_rent_revocation WHERE world_id=$1",
  [ind.worldId],
);
console.log("SCOPED_RLS_READBACK_5_OF_5_DISPOSABLE_ONLY", i, r);

const good = await check();
assert.equal(good.read_only, true);
assert.equal(good.industry_exact, true);
assert.equal(good.deposit_exact, true);
assert.equal(good.rent_exact, true);
await fdb.exec(
  "UPDATE world_v2.postwar_industry_original SET document_text=replace(document_text,'PINNED_SOURCE_ORIGINALS_NOT_OPERATION_APPROVAL','INVALID') WHERE facility_id=(SELECT facility_id FROM world_v2.postwar_industry_original LIMIT 1)",
);
assert.equal((await check()).industry_exact, false);
await fdb.exec(
  "UPDATE world_v2.postwar_industry_deposit_original SET opening_amount=opening_amount+1 WHERE kind=(SELECT kind FROM world_v2.postwar_industry_deposit_original LIMIT 1)",
);
assert.equal((await check()).deposit_exact, false);
await fdb.exec(
  "UPDATE world_v2.postwar_beneficial_rent_source SET receipt_bytes=jsonb_set(receipt_bytes::jsonb,'{rentPaidAtOpening}','\"1\"')::text WHERE country_id=(SELECT country_id FROM world_v2.postwar_beneficial_rent_source LIMIT 1)",
);
assert.equal((await check()).rent_exact, false);
console.log("EXACT_SOURCE_READBACK_SYNTHETIC_4_OF_4");
await fdb.close();
