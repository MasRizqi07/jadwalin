-- Phase A: Production operations schema evolution (listing lifecycle, tenant governance,
-- checkout expiry, human-readable booking codes, completion/no-show states, and verified reviews).

ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_status_check;
ALTER TABLE listings ADD CONSTRAINT listings_status_check
  CHECK (status IN ('active', 'paused', 'archived'));
ALTER TABLE listings ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_status_check
  CHECK (status IN ('active', 'suspended'));
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS suspended_reason text;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_code text;
UPDATE bookings
   SET booking_code = 'JDL-' || upper(substr(replace(id::text, '-', ''), 1, 8))
 WHERE booking_code IS NULL;
ALTER TABLE bookings ALTER COLUMN booking_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bookings_booking_code_unique ON bookings (booking_code);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS checkout_expires_at timestamptz;
UPDATE bookings
   SET checkout_expires_at = created_at + interval '30 minutes'
 WHERE status = 'pending_payment' AND checkout_expires_at IS NULL;

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('held', 'pending_payment', 'confirmed', 'completed', 'no_show', 'refund_requested', 'cancelled', 'expired'));

ALTER TABLE booking_events DROP CONSTRAINT IF EXISTS booking_events_from_status_check;
ALTER TABLE booking_events ADD CONSTRAINT booking_events_from_status_check
  CHECK (from_status IS NULL OR from_status IN ('held', 'pending_payment', 'confirmed', 'completed', 'no_show', 'refund_requested', 'cancelled', 'expired'));

ALTER TABLE booking_events DROP CONSTRAINT IF EXISTS booking_events_to_status_check;
ALTER TABLE booking_events ADD CONSTRAINT booking_events_to_status_check
  CHECK (to_status IN ('held', 'pending_payment', 'confirmed', 'completed', 'no_show', 'refund_requested', 'cancelled', 'expired'));

CREATE TABLE IF NOT EXISTS reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  listing_id uuid NOT NULL,
  booking_id uuid NOT NULL UNIQUE,
  reviewer_name text NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reviews_tenant_booking_fk
    FOREIGN KEY (booking_id, tenant_id) REFERENCES bookings (id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT reviews_tenant_listing_fk
    FOREIGN KEY (listing_id, tenant_id) REFERENCES listings (id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS listings_discovery_filter_idx ON listings (city, status, area, price_idr);
CREATE INDEX IF NOT EXISTS bookings_pending_expiry_idx ON bookings (checkout_expires_at) WHERE status = 'pending_payment';
CREATE INDEX IF NOT EXISTS bookings_tenant_status_start_idx ON bookings (tenant_id, status, slot_start DESC);
CREATE INDEX IF NOT EXISTS reviews_listing_created_idx ON reviews (listing_id, created_at DESC);

CREATE OR REPLACE VIEW public_available_slots WITH (security_barrier = true) AS
SELECT s.id, s.tenant_id, s.listing_id, s.starts_at, s.ends_at
  FROM schedules s
  JOIN listings l ON l.id = s.listing_id AND l.tenant_id = s.tenant_id
  JOIN tenants t ON t.id = s.tenant_id
 WHERE l.status = 'active' AND t.status = 'active'
   AND s.starts_at > now()
   AND NOT EXISTS (
     SELECT 1 FROM slot_holds h
      WHERE h.listing_id = s.listing_id AND h.slot_start = s.starts_at AND h.expires_at > now()
   )
   AND NOT EXISTS (
     SELECT 1 FROM bookings b
      WHERE b.listing_id = s.listing_id AND b.slot_start = s.starts_at
        AND (
          b.status IN ('held', 'confirmed', 'completed')
          OR (b.status = 'pending_payment' AND (b.checkout_expires_at IS NULL OR b.checkout_expires_at > now()))
        )
   );

ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reviews_public_read ON reviews;
CREATE POLICY reviews_public_read ON reviews FOR SELECT USING (true);

DROP POLICY IF EXISTS reviews_tenant_insert ON reviews;
CREATE POLICY reviews_tenant_insert ON reviews FOR INSERT
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS reviews_admin_all ON reviews;
CREATE POLICY reviews_admin_all ON reviews
  USING (current_setting('app.is_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_admin', true) = 'true');

DROP POLICY IF EXISTS bookings_public_code_lookup ON bookings;
CREATE POLICY bookings_public_code_lookup ON bookings FOR SELECT
  USING (booking_code = current_setting('app.public_booking_code', true));

DROP POLICY IF EXISTS bookings_admin_update ON bookings;
CREATE POLICY bookings_admin_update ON bookings FOR UPDATE
  USING (current_setting('app.is_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_admin', true) = 'true');

DROP POLICY IF EXISTS booking_events_public_lookup ON booking_events;
CREATE POLICY booking_events_public_lookup ON booking_events FOR SELECT
  USING (booking_id::text = current_setting('app.public_booking_id', true));

DROP POLICY IF EXISTS booking_events_admin_all ON booking_events;
CREATE POLICY booking_events_admin_all ON booking_events
  USING (current_setting('app.is_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_admin', true) = 'true');

DROP POLICY IF EXISTS slot_holds_admin_delete ON slot_holds;
CREATE POLICY slot_holds_admin_delete ON slot_holds FOR DELETE
  USING (current_setting('app.is_admin', true) = 'true');

DROP POLICY IF EXISTS tenant_users_admin_read ON tenant_users;
CREATE POLICY tenant_users_admin_read ON tenant_users FOR SELECT
  USING (current_setting('app.is_admin', true) = 'true');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jadwalin_app') THEN
    GRANT SELECT, INSERT ON reviews TO jadwalin_app;
    GRANT UPDATE ON listings, schedules, slot_holds, tenant_users TO jadwalin_app;
    GRANT DELETE ON schedules, tenant_users TO jadwalin_app;
  END IF;
END $$;
