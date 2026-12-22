-- REVIEW ONLY, included in protected source import transaction.
CREATE TABLE world_v2.opening_seed_derivative_manifest (
 world_id text NOT NULL REFERENCES world_v2.opening_seed_payload_manifest(world_id),
 kind text NOT NULL CHECK(kind IN ('INVENTORY_BATCH_IDS','SOCIAL_REGISTRATION','FINANCE_COUNTRY_IDENTITY','OFFICE_PROJECTION_CAPSULES')),
 canonical_sha256 text NOT NULL CHECK(canonical_sha256 ~ '^[a-f0-9]{64}$'),
 derivative_sha256 text NOT NULL CHECK(derivative_sha256 ~ '^[a-f0-9]{64}$'),
 record_count int NOT NULL CHECK(record_count>0),
 derivative_payload text NOT NULL CHECK(octet_length(derivative_payload)>0 and octet_length(derivative_payload)<=2097152 and encode(sha256(convert_to(derivative_payload,'UTF8')),'hex')=derivative_sha256),
 expected_rows jsonb NOT NULL CHECK(jsonb_typeof(expected_rows)='array' and jsonb_array_length(expected_rows)=record_count),
 PRIMARY KEY(world_id,kind)
);
CREATE TABLE world_v2.opening_inventory_batch_index (
 world_id text NOT NULL,batch_id text NOT NULL CHECK(batch_id<>''),
 kind text NOT NULL DEFAULT 'INVENTORY_BATCH_IDS' CHECK(kind='INVENTORY_BATCH_IDS'),
 PRIMARY KEY(world_id,batch_id),
 FOREIGN KEY(world_id,kind) REFERENCES world_v2.opening_seed_derivative_manifest(world_id,kind)
);
CREATE TABLE world_v2.opening_social_registration_index (
 world_id text NOT NULL,country_id text NOT NULL,source_id text NOT NULL,source_payload_hash text NOT NULL,
 kind text NOT NULL DEFAULT 'SOCIAL_REGISTRATION' CHECK(kind='SOCIAL_REGISTRATION'),
 PRIMARY KEY(world_id,country_id),
 FOREIGN KEY(world_id,kind) REFERENCES world_v2.opening_seed_derivative_manifest(world_id,kind)
);
CREATE TABLE world_v2.opening_finance_identity_index (
 world_id text NOT NULL,country_id text NOT NULL,government_entity_id text NOT NULL,currency text NOT NULL,
 kind text NOT NULL DEFAULT 'FINANCE_COUNTRY_IDENTITY' CHECK(kind='FINANCE_COUNTRY_IDENTITY'),
 PRIMARY KEY(world_id,country_id),
 FOREIGN KEY(world_id,kind) REFERENCES world_v2.opening_seed_derivative_manifest(world_id,kind)
);
CREATE FUNCTION world_v2.guard_opening_seed_derivative_manifest()
 RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $guard$
DECLARE p jsonb; rows jsonb;
BEGIN
 p:=NEW.derivative_payload::jsonb;
 IF NOT EXISTS(SELECT FROM world_v2.opening_seed_payload_manifest m WHERE m.world_id=NEW.world_id AND m.canonical_sha256=NEW.canonical_sha256)
 OR p->>'worldId' IS DISTINCT FROM NEW.world_id OR p->>'canonicalSha256' IS DISTINCT FROM NEW.canonical_sha256
 THEN RAISE EXCEPTION 'OPENING_DERIVATIVE_SOURCE_MISMATCH'; END IF;
 IF NEW.kind='INVENTORY_BATCH_IDS' THEN
  SELECT jsonb_agg(jsonb_build_array(value) ORDER BY ord) INTO rows FROM jsonb_array_elements_text(p->'batchIds') WITH ORDINALITY x(value,ord);
 ELSIF NEW.kind='SOCIAL_REGISTRATION' THEN
  SELECT jsonb_agg(jsonb_build_array(value,p->>'sourceId',p->>'sourcePayloadHash') ORDER BY ord) INTO rows FROM jsonb_array_elements_text(p->'countryIds') WITH ORDINALITY x(value,ord);
 ELSIF NEW.kind='FINANCE_COUNTRY_IDENTITY' THEN
  SELECT jsonb_agg(jsonb_build_array(value->>'countryId',value->>'governmentEntityId',value->>'currency') ORDER BY ord) INTO rows FROM jsonb_array_elements(p->'countries') WITH ORDINALITY x(value,ord);
 ELSE
  -- Projection capsule publishers must add their own exact row contract.
  RAISE EXCEPTION 'OPENING_DERIVATIVE_KIND_NOT_ACTIVATED';
 END IF;
 IF rows IS DISTINCT FROM NEW.expected_rows OR jsonb_array_length(rows)<>NEW.record_count
 OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(rows)x)<>NEW.record_count
 THEN RAISE EXCEPTION 'OPENING_DERIVATIVE_SHAPE_MISMATCH'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER derivative_manifest_insert_scope BEFORE INSERT ON world_v2.opening_seed_derivative_manifest
 FOR EACH ROW EXECUTE FUNCTION world_v2.guard_opening_seed_derivative_manifest();
CREATE FUNCTION world_v2.guard_opening_seed_derivative_row()
 RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $guard$
DECLARE candidate jsonb;
BEGIN
 IF TG_TABLE_NAME='opening_inventory_batch_index' THEN candidate:=jsonb_build_array(NEW.batch_id);
 ELSIF TG_TABLE_NAME='opening_social_registration_index' THEN candidate:=jsonb_build_array(NEW.country_id,NEW.source_id,NEW.source_payload_hash);
 ELSIF TG_TABLE_NAME='opening_finance_identity_index' THEN candidate:=jsonb_build_array(NEW.country_id,NEW.government_entity_id,NEW.currency);
 ELSE RAISE EXCEPTION 'OPENING_DERIVATIVE_KIND_NOT_ACTIVATED'; END IF;
 IF NOT EXISTS(SELECT FROM world_v2.opening_seed_derivative_manifest m WHERE m.world_id=NEW.world_id AND m.kind=NEW.kind AND EXISTS(SELECT FROM jsonb_array_elements(m.expected_rows) x(value) WHERE x.value=candidate))
 THEN RAISE EXCEPTION 'OPENING_DERIVATIVE_ROW_MISMATCH'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER derivative_inventory_insert_scope BEFORE INSERT ON world_v2.opening_inventory_batch_index FOR EACH ROW EXECUTE FUNCTION world_v2.guard_opening_seed_derivative_row();
CREATE TRIGGER derivative_social_insert_scope BEFORE INSERT ON world_v2.opening_social_registration_index FOR EACH ROW EXECUTE FUNCTION world_v2.guard_opening_seed_derivative_row();
CREATE TRIGGER derivative_finance_insert_scope BEFORE INSERT ON world_v2.opening_finance_identity_index FOR EACH ROW EXECUTE FUNCTION world_v2.guard_opening_seed_derivative_row();
REVOKE ALL ON FUNCTION world_v2.guard_opening_seed_derivative_manifest(),world_v2.guard_opening_seed_derivative_row() FROM PUBLIC;
-- Native approved transaction inserts derivative manifest SHA and expected count
-- from independently regenerated pinned canonical artifact; cannot derive pins
-- from caller input. Then insert records only from exact digest-checked compact
-- byte payload, not from arbitrary lists. Verify PK uniqueness, exact count,
-- identity, same-world, and equality to expected ordered set before commit.
DO $guard$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['opening_seed_derivative_manifest','opening_inventory_batch_index','opening_social_registration_index','opening_finance_identity_index'] LOOP
 EXECUTE format('ALTER TABLE world_v2.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE world_v2.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON world_v2.%I FROM PUBLIC,anon,authenticated,service_role',t);
 EXECUTE format('CREATE TRIGGER immutable_rows BEFORE UPDATE OR DELETE ON world_v2.%I FOR EACH ROW EXECUTE FUNCTION world_v2.reject_authoritative_history_mutation()',t);
 EXECUTE format('CREATE TRIGGER no_truncate BEFORE TRUNCATE ON world_v2.%I FOR EACH STATEMENT EXECUTE FUNCTION world_v2.reject_authoritative_history_mutation()',t);
 END LOOP;
END $guard$;
-- Do not add unconstrained post-commit inserts. Seal each derivative's
-- expected keys/digests in the native manifest or guard insert by exact pins,
-- as in the seed chunks. Validate derivative_manifest canonical SHA matches
-- seed_payload_manifest before use. Existing source owners receive only their
-- specific compact index's World-scoped SELECT/RLS, never raw seed access.
