-- Add tenant-consistency safeguards without creating or changing any application data.
ALTER TABLE listings ADD CONSTRAINT listings_id_tenant_unique UNIQUE (id, tenant_id);

ALTER TABLE schedules
  ADD CONSTRAINT schedules_tenant_listing_fk
  FOREIGN KEY (listing_id, tenant_id) REFERENCES listings (id, tenant_id) NOT VALID;
ALTER TABLE slot_holds
  ADD CONSTRAINT holds_tenant_listing_fk
  FOREIGN KEY (listing_id, tenant_id) REFERENCES listings (id, tenant_id) NOT VALID;
ALTER TABLE bookings
  ADD CONSTRAINT bookings_tenant_listing_fk
  FOREIGN KEY (listing_id, tenant_id) REFERENCES listings (id, tenant_id) NOT VALID;
ALTER TABLE bookings ADD CONSTRAINT bookings_id_tenant_unique UNIQUE (id, tenant_id);
ALTER TABLE payment_attempts
  ADD CONSTRAINT payments_tenant_booking_fk
  FOREIGN KEY (booking_id, tenant_id) REFERENCES bookings (id, tenant_id) NOT VALID;

CREATE TABLE booking_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  booking_id uuid NOT NULL,
  event_type text NOT NULL,
  from_status text CHECK (from_status IN ('held', 'pending_payment', 'confirmed', 'cancelled', 'expired')),
  to_status text NOT NULL CHECK (to_status IN ('held', 'pending_payment', 'confirmed', 'cancelled', 'expired')),
  actor_principal_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT booking_events_tenant_booking_fk
    FOREIGN KEY (booking_id, tenant_id) REFERENCES bookings (id, tenant_id) ON DELETE RESTRICT
);
ALTER TABLE schedules ADD CONSTRAINT schedules_slot_order CHECK (ends_at > starts_at) NOT VALID;
ALTER TABLE slot_holds ADD CONSTRAINT holds_slot_order CHECK (slot_end > slot_start) NOT VALID;

-- Expired holds must not permanently block the same slot. Concurrent hold creators
-- are serialized with a transaction-scoped advisory lock in the repository.
ALTER TABLE slot_holds DROP CONSTRAINT IF EXISTS slot_holds_listing_id_slot_start_key;
CREATE INDEX slot_holds_lookup_idx ON slot_holds (listing_id, slot_start, expires_at);
CREATE INDEX schedules_listing_start_idx ON schedules (listing_id, starts_at);
CREATE INDEX bookings_listing_start_status_idx ON bookings (listing_id, slot_start, status);
CREATE INDEX payments_tenant_created_idx ON payment_attempts (tenant_id, created_at DESC);
CREATE INDEX booking_events_tenant_created_idx ON booking_events (tenant_id, created_at DESC);
CREATE INDEX booking_events_booking_created_idx ON booking_events (booking_id, created_at);
CREATE INDEX outbox_pending_idx ON outbox (created_at) WHERE delivered_at IS NULL;

-- Scope every tenant-owned table to a transaction-local tenant context.
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS listings_public ON listings;
DROP POLICY IF EXISTS tenant_listings ON listings;
DROP POLICY IF EXISTS tenant_bookings ON bookings;
DROP POLICY IF EXISTS tenant_holds ON slot_holds;

CREATE POLICY listings_public ON listings FOR SELECT USING (status = 'active');
CREATE POLICY tenant_listings ON listings
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_bookings ON bookings
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_holds ON slot_holds
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenants_public_active ON tenants FOR SELECT USING (status = 'active');
CREATE POLICY tenant_users_scope ON tenant_users
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY schedules_scope ON schedules
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY payment_attempts_scope ON payment_attempts
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY outbox_scope ON outbox
  USING (tenant_id IS NOT NULL AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id IS NOT NULL AND tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY booking_events_scope ON booking_events
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

-- A deliberately narrow security-invoker-facing view supports public availability
-- without exposing hold IDs, customer data, or other tenants' operational rows.
-- The view owner applies row-level access to its base tables; only non-sensitive
-- available time slots are returned to anonymous discovery callers.
CREATE VIEW public_available_slots WITH (security_barrier = true) AS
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
        AND b.status IN ('held', 'pending_payment', 'confirmed')
   );
