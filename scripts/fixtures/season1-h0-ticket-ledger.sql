-- Review/isolated test fixture only. Not a production migration.
BEGIN;
CREATE ROLE h0_ticket_allocate NOLOGIN;
CREATE ROLE h0_ticket_claim NOLOGIN;
CREATE ROLE h0_ticket_witness NOLOGIN;
CREATE SCHEMA season1_h0_ticket;
REVOKE ALL ON SCHEMA season1_h0_ticket FROM PUBLIC;

CREATE TABLE season1_h0_ticket.assignment (
  ticket_id text PRIMARY KEY CHECK (ticket_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
  run_digest text NOT NULL UNIQUE CHECK (run_digest ~ '^[0-9a-f]{64}$'),
  intent_digest text NOT NULL CHECK (intent_digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  UNIQUE (ticket_id, run_digest)
);
CREATE TABLE season1_h0_ticket.consumption (
  ticket_id text PRIMARY KEY,
  run_digest text NOT NULL,
  manifest_digest text NOT NULL CHECK (manifest_digest ~ '^[0-9a-f]{64}$'),
  approval_digest text NOT NULL CHECK (approval_digest ~ '^[0-9a-f]{64}$'),
  consumed_at timestamptz NOT NULL,
  FOREIGN KEY (ticket_id, run_digest)
    REFERENCES season1_h0_ticket.assignment (ticket_id, run_digest)
);
REVOKE ALL ON ALL TABLES IN SCHEMA season1_h0_ticket FROM PUBLIC;

CREATE FUNCTION season1_h0_ticket.claim(text, text, text, text)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $fn$
  WITH observed AS MATERIALIZED (SELECT clock_timestamp() AS at),
  inserted AS (
    INSERT INTO season1_h0_ticket.consumption
      (ticket_id, run_digest, manifest_digest, approval_digest, consumed_at)
    SELECT a.ticket_id, a.run_digest, $3, $4, o.at
    FROM season1_h0_ticket.assignment a CROSS JOIN observed o
    WHERE a.ticket_id = $1 AND a.run_digest = $2 AND a.expires_at > o.at
    ON CONFLICT (ticket_id) DO NOTHING
    RETURNING 1
  )
  SELECT EXISTS (SELECT FROM inserted);
$fn$;
REVOKE ALL ON FUNCTION season1_h0_ticket.claim(text, text, text, text) FROM PUBLIC;
GRANT USAGE ON SCHEMA season1_h0_ticket TO h0_ticket_allocate, h0_ticket_claim, h0_ticket_witness;
GRANT INSERT ON season1_h0_ticket.assignment TO h0_ticket_allocate;
GRANT EXECUTE ON FUNCTION season1_h0_ticket.claim(text, text, text, text) TO h0_ticket_claim;
GRANT SELECT ON season1_h0_ticket.assignment, season1_h0_ticket.consumption TO h0_ticket_witness;
COMMIT;
