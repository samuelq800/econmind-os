-- REVIEW ONLY. Install in the protected CHUNKED source-only import transaction.
-- Unsupported legacy publishers are explicitly closed rather than creating
-- silent empty projections or unverified registration/policy rows.
CREATE FUNCTION world_v2.reject_unconverted_chunked_publication()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $guard$
BEGIN
 IF EXISTS(SELECT FROM world_v2.opening_seed s
   WHERE s.world_id=NEW.world_id AND s.payload_storage='CHUNKED')
 THEN RAISE EXCEPTION 'CHUNKED_OPENING_PUBLICATION_NOT_ACTIVATED'
   USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION world_v2.reject_unconverted_chunked_publication() FROM PUBLIC;
CREATE TRIGGER aa_chunked_projection_preactivation_guard
 BEFORE INSERT ON world_v2.postwar_office_projection_document FOR EACH ROW
 EXECUTE FUNCTION world_v2.reject_unconverted_chunked_publication();
CREATE TRIGGER aa_chunked_finance_policy_preactivation_guard
 BEFORE INSERT ON world_v2.finance_budget_policy_original FOR EACH ROW
 EXECUTE FUNCTION world_v2.reject_unconverted_chunked_publication();
CREATE TRIGGER aa_chunked_social_registration_preactivation_guard
 BEFORE INSERT ON world_v2.social_operating_source_registration FOR EACH ROW
 EXECUTE FUNCTION world_v2.reject_unconverted_chunked_publication();
-- Drop each guard only in a later reviewed migration that installs and passes
-- its exact compact adapter under the original owner and ACL constraints.
