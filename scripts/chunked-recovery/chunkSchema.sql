-- REVIEW CANDIDATE ONLY. Install in the same protected, locked, atomic source
-- import transaction. Existing INLINE rows remain valid. Do not execute alone.
ALTER TABLE world_v2.opening_seed ALTER COLUMN canonical_payload DROP NOT NULL;
ALTER TABLE world_v2.opening_seed ADD COLUMN payload_storage text NOT NULL DEFAULT 'INLINE';
ALTER TABLE world_v2.opening_seed ADD CONSTRAINT opening_seed_payload_representation
 CHECK ((payload_storage='INLINE' AND canonical_payload IS NOT NULL AND canonical_payload<>'')
     OR (payload_storage='CHUNKED' AND canonical_payload IS NULL));
CREATE TABLE world_v2.opening_seed_payload_manifest (
 world_id text PRIMARY KEY,
 seed_fingerprint text NOT NULL,
 canonical_sha256 text NOT NULL CHECK (canonical_sha256 ~ '^[a-f0-9]{64}$'),
 replay_sha256 text NOT NULL CHECK (replay_sha256 ~ '^[a-f0-9]{64}$'),
 canonical_bytes bigint NOT NULL CHECK (canonical_bytes BETWEEN 1 AND 268435456),
 chunk_count int NOT NULL CHECK (chunk_count BETWEEN 1 AND 128),
 expected_chunks jsonb NOT NULL CHECK (jsonb_typeof(expected_chunks)='array' AND jsonb_array_length(expected_chunks)=chunk_count),
 authorization_manifest_sha256 text NOT NULL CHECK (authorization_manifest_sha256 ~ '^[a-f0-9]{64}$'),
 release_manifest_sha256 text NOT NULL CHECK (release_manifest_sha256 ~ '^[a-f0-9]{64}$'),
 native_run_id bigint NOT NULL CHECK(native_run_id>0),
 FOREIGN KEY(world_id,seed_fingerprint) REFERENCES world_v2.opening_seed(world_id,seed_fingerprint)
);
CREATE TABLE world_v2.opening_seed_payload_chunk (
 world_id text NOT NULL REFERENCES world_v2.opening_seed_payload_manifest(world_id),
 ordinal int NOT NULL CHECK (ordinal>=0),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 2097152),
 chunk_sha256 text NOT NULL CHECK(encode(sha256(content),'hex')=chunk_sha256),
 PRIMARY KEY(world_id,ordinal)
);
ALTER TABLE world_v2.opening_seed_payload_manifest ENABLE ROW LEVEL SECURITY;
ALTER TABLE world_v2.opening_seed_payload_manifest FORCE ROW LEVEL SECURITY;
ALTER TABLE world_v2.opening_seed_payload_chunk ENABLE ROW LEVEL SECURITY;
ALTER TABLE world_v2.opening_seed_payload_chunk FORCE ROW LEVEL SECURITY;
REVOKE ALL ON world_v2.opening_seed_payload_manifest,world_v2.opening_seed_payload_chunk FROM PUBLIC,anon,authenticated,service_role;
-- No new runtime principal; explicit ACL/RLS grants for existing roles must be
-- audited separately and scope-matched. Do not grant raw chunks to page readers.
CREATE FUNCTION world_v2.guard_opening_seed_payload_manifest()
 RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $guard$
DECLARE spec jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM world_v2.opening_seed s WHERE s.world_id=NEW.world_id
    AND s.seed_fingerprint=NEW.seed_fingerprint AND s.payload_storage='CHUNKED'
    AND s.canonical_payload IS NULL
    AND encode(sha256(convert_to(s.replay_binding,'UTF8')),'hex')=NEW.replay_sha256)
 THEN RAISE EXCEPTION 'CHUNKED_OPENING_SEED_MANIFEST_MISMATCH'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(NEW.expected_chunks) WITH ORDINALITY x(spec,ord)
   WHERE jsonb_typeof(x.spec) IS DISTINCT FROM 'array' OR jsonb_array_length(x.spec)<>3
      OR x.spec->>0 IS DISTINCT FROM (x.ord-1)::text
      OR coalesce(x.spec->>1,'') !~ '^[1-9][0-9]{0,6}$'
      OR (x.spec->>1)::int NOT BETWEEN 1 AND 2097152
      OR coalesce(x.spec->>2,'') !~ '^[a-f0-9]{64}$')
 OR (SELECT sum((x.spec->>1)::bigint) FROM jsonb_array_elements(NEW.expected_chunks) x(spec))<>NEW.canonical_bytes
 THEN RAISE EXCEPTION 'CHUNKED_OPENING_SEED_MANIFEST_SHAPE'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER opening_seed_payload_manifest_insert_scope BEFORE INSERT ON world_v2.opening_seed_payload_manifest
 FOR EACH ROW EXECUTE FUNCTION world_v2.guard_opening_seed_payload_manifest();
CREATE FUNCTION world_v2.guard_opening_seed_payload_chunk()
 RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $guard$
DECLARE spec jsonb;
BEGIN
 SELECT m.expected_chunks->NEW.ordinal INTO spec FROM world_v2.opening_seed_payload_manifest m WHERE m.world_id=NEW.world_id AND NEW.ordinal<m.chunk_count;
 IF spec IS NULL OR spec->>0 IS DISTINCT FROM NEW.ordinal::text
 OR spec->>1 IS DISTINCT FROM octet_length(NEW.content)::text
 OR spec->>2 IS DISTINCT FROM NEW.chunk_sha256
 THEN RAISE EXCEPTION 'CHUNKED_OPENING_SEED_CHUNK_MISMATCH'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER opening_seed_payload_chunk_insert_scope BEFORE INSERT ON world_v2.opening_seed_payload_chunk
 FOR EACH ROW EXECUTE FUNCTION world_v2.guard_opening_seed_payload_chunk();
CREATE TRIGGER opening_seed_payload_chunks_immutable BEFORE UPDATE OR DELETE ON world_v2.opening_seed_payload_chunk
 FOR EACH ROW EXECUTE FUNCTION world_v2.reject_authoritative_history_mutation();
CREATE TRIGGER opening_seed_payload_chunks_no_truncate BEFORE TRUNCATE ON world_v2.opening_seed_payload_chunk
 FOR EACH STATEMENT EXECUTE FUNCTION world_v2.reject_authoritative_history_mutation();
CREATE TRIGGER opening_seed_payload_manifest_immutable BEFORE UPDATE OR DELETE ON world_v2.opening_seed_payload_manifest
 FOR EACH ROW EXECUTE FUNCTION world_v2.reject_authoritative_history_mutation();
CREATE TRIGGER opening_seed_payload_manifest_no_truncate BEFORE TRUNCATE ON world_v2.opening_seed_payload_manifest
 FOR EACH STATEMENT EXECUTE FUNCTION world_v2.reject_authoritative_history_mutation();
REVOKE ALL ON FUNCTION world_v2.guard_opening_seed_payload_manifest(),world_v2.guard_opening_seed_payload_chunk() FROM PUBLIC;
-- Final source import must create header, native-authorized manifest, exact
-- per-chunk rows and immutable actual 490 source/HOLD in ONE transaction.
-- Assert exact stage source hashes, manifest count/bytes, every expected
-- chunk, source actual SHA/490, H0, new run provenance, no active admission.
-- Drop only the old stage after all checks pass. Fresh native approval required.
