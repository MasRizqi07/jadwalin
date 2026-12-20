ALTER TABLE outbox
  ADD COLUMN published_at timestamptz,
  ADD COLUMN publish_lease_until timestamptz,
  ADD COLUMN delivery_lease_until timestamptz,
  ADD COLUMN attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0);

CREATE INDEX outbox_dispatch_idx
  ON outbox (created_at)
  WHERE delivered_at IS NULL AND published_at IS NULL;

CREATE POLICY outbox_admin_read ON outbox FOR SELECT
  USING (current_setting('app.is_admin', true) = 'true');
CREATE POLICY outbox_admin_update ON outbox FOR UPDATE
  USING (current_setting('app.is_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_admin', true) = 'true');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jadwalin_app') THEN
    GRANT SELECT, INSERT, UPDATE ON outbox TO jadwalin_app;
  END IF;
END $$;
