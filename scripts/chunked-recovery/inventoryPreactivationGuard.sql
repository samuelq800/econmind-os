-- REVIEW ONLY. This safety trigger must precede activation of CHUNKED mode.
-- The production inventory validator may otherwise interpret NULL as empty.
-- PostgreSQL owner and scoped grants require the actual catalog review.
CREATE FUNCTION world_v2.reject_unconverted_chunked_inventory_posting()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $guard$
BEGIN
 IF NEW.operation='PRODUCE_AND_CONSUME'
 AND EXISTS(SELECT FROM world_v2.opening_seed s
    WHERE s.world_id=NEW.world_id AND s.payload_storage='CHUNKED')
 THEN RAISE EXCEPTION 'CHUNKED_OPENING_INVENTORY_INDEX_NOT_ACTIVATED'
   USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION world_v2.reject_unconverted_chunked_inventory_posting() FROM PUBLIC;
CREATE TRIGGER aa_chunked_inventory_preactivation_guard
 BEFORE INSERT ON world_v2.inventory_posting FOR EACH ROW
 EXECUTE FUNCTION world_v2.reject_unconverted_chunked_inventory_posting();
-- Do not remove until the actual legacy validator's opening batch-id check is
-- replaced by a reviewed immutable exact index and same-World tests pass.
