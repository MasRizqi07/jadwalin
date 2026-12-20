ALTER TABLE tenants ADD COLUMN xendit_account_id text;
CREATE UNIQUE INDEX tenants_xendit_account_id_unique
  ON tenants (xendit_account_id) WHERE xendit_account_id IS NOT NULL;

CREATE TABLE business_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id text NOT NULL,
  business_name text NOT NULL,
  category text NOT NULL,
  city text NOT NULL,
  area text NOT NULL,
  description text NOT NULL,
  contact_email text NOT NULL,
  contact_phone text NOT NULL,
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'approved', 'rejected')),
  tenant_id uuid REFERENCES tenants(id),
  review_notes text,
  reviewed_by text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CHECK ((status = 'approved') = (tenant_id IS NOT NULL))
);
CREATE UNIQUE INDEX business_applications_one_pending_per_principal
  ON business_applications (principal_id) WHERE status = 'pending_review';
CREATE INDEX business_applications_review_idx
  ON business_applications (status, submitted_at);

ALTER TABLE bookings ADD COLUMN hold_id uuid UNIQUE REFERENCES slot_holds(id);
ALTER TABLE bookings ADD COLUMN price_idr bigint CHECK (price_idr IS NULL OR price_idr >= 0);
ALTER TABLE bookings ADD COLUMN commission_idr bigint NOT NULL DEFAULT 10000 CHECK (commission_idr >= 0);
ALTER TABLE slot_holds ADD COLUMN price_idr bigint;
UPDATE slot_holds h SET price_idr = l.price_idr
  FROM listings l WHERE l.id = h.listing_id AND h.price_idr IS NULL;
ALTER TABLE slot_holds ALTER COLUMN price_idr SET NOT NULL;
ALTER TABLE slot_holds ADD CONSTRAINT slot_holds_price_nonnegative CHECK (price_idr >= 0);
ALTER TABLE bookings DROP CONSTRAINT bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('held', 'pending_payment', 'confirmed', 'refund_requested', 'cancelled', 'expired'));

ALTER TABLE booking_events DROP CONSTRAINT booking_events_from_status_check;
ALTER TABLE booking_events ADD CONSTRAINT booking_events_from_status_check
  CHECK (from_status IS NULL OR from_status IN ('held', 'pending_payment', 'confirmed', 'refund_requested', 'cancelled', 'expired'));
ALTER TABLE booking_events DROP CONSTRAINT booking_events_to_status_check;
ALTER TABLE booking_events ADD CONSTRAINT booking_events_to_status_check
  CHECK (to_status IN ('held', 'pending_payment', 'confirmed', 'refund_requested', 'cancelled', 'expired'));

ALTER TABLE payment_attempts DROP CONSTRAINT payment_attempts_status_check;
ALTER TABLE payment_attempts ADD CONSTRAINT payment_attempts_status_check
  CHECK (status IN ('pending', 'paid', 'failed', 'refund_requested', 'refunded', 'reconciliation_required'));
ALTER TABLE payment_attempts ADD COLUMN provider_reference_id text;
ALTER TABLE payment_attempts ADD COLUMN provider_session_id text;
ALTER TABLE payment_attempts ADD COLUMN provider_payment_id text;
ALTER TABLE payment_attempts ADD COLUMN merchant_account_id text;
ALTER TABLE payment_attempts ADD COLUMN checkout_url text;
ALTER TABLE payment_attempts ADD COLUMN split_status text NOT NULL DEFAULT 'not_started'
  CHECK (split_status IN ('not_started', 'pending', 'completed', 'failed'));
ALTER TABLE payment_attempts ADD COLUMN reconciliation_status text NOT NULL DEFAULT 'not_required'
  CHECK (reconciliation_status IN ('not_required', 'open', 'resolved'));
ALTER TABLE payment_attempts ADD COLUMN reconciliation_notes text;
ALTER TABLE payment_attempts ADD COLUMN reconciled_by text;
ALTER TABLE payment_attempts ADD COLUMN reconciled_at timestamptz;
ALTER TABLE payment_attempts ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX payment_attempts_provider_reference_unique
  ON payment_attempts (provider, provider_reference_id) WHERE provider_reference_id IS NOT NULL;
CREATE UNIQUE INDEX payment_attempts_provider_session_unique
  ON payment_attempts (provider_session_id) WHERE provider_session_id IS NOT NULL;
CREATE UNIQUE INDEX payment_attempts_provider_payment_unique
  ON payment_attempts (provider_payment_id) WHERE provider_payment_id IS NOT NULL;

CREATE TABLE payment_split_events (
  id text PRIMARY KEY,
  tenant_id uuid NOT NULL,
  booking_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('COMPLETED', 'FAILED')),
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_split_events_tenant_booking_fk
    FOREIGN KEY (booking_id, tenant_id) REFERENCES bookings (id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX payment_split_events_booking_idx ON payment_split_events (booking_id, received_at DESC);

CREATE TABLE refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  booking_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending_manual_reconciliation'
    CHECK (status IN ('pending_manual_reconciliation', 'manual_review_required', 'refunded', 'rejected')),
  reason text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by text,
  review_notes text,
  CONSTRAINT refund_requests_one_per_booking UNIQUE (booking_id),
  CONSTRAINT refund_requests_tenant_booking_fk
    FOREIGN KEY (booking_id, tenant_id) REFERENCES bookings (id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX refund_requests_review_idx ON refund_requests (status, requested_at);

DROP POLICY tenant_users_scope ON tenant_users;
CREATE POLICY tenant_users_scope ON tenant_users FOR ALL
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_users_self_read ON tenant_users FOR SELECT
  USING (principal_id = current_setting('app.principal_id', true));

ALTER TABLE business_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY business_applications_owner ON business_applications FOR SELECT
  USING (principal_id = current_setting('app.principal_id', true));
CREATE POLICY business_applications_admin_read ON business_applications FOR SELECT
  USING (current_setting('app.is_admin', true) = 'true');
CREATE POLICY business_applications_owner_insert ON business_applications FOR INSERT
  WITH CHECK (principal_id = current_setting('app.principal_id', true) AND status = 'pending_review');
CREATE POLICY business_applications_admin_update ON business_applications FOR UPDATE
  USING (current_setting('app.is_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_admin', true) = 'true');

ALTER TABLE payment_split_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_split_events_scope ON payment_split_events
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

ALTER TABLE refund_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY refund_requests_tenant_scope ON refund_requests
  USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenants_admin_insert ON tenants FOR INSERT
  WITH CHECK (current_setting('app.is_admin', true) = 'true');
CREATE POLICY tenants_admin_update ON tenants FOR UPDATE
  USING (current_setting('app.is_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_admin', true) = 'true');
CREATE POLICY tenants_admin_read ON tenants FOR SELECT
  USING (current_setting('app.is_admin', true) = 'true');
CREATE POLICY bookings_admin_read ON bookings FOR SELECT
  USING (current_setting('app.is_admin', true) = 'true');
CREATE POLICY payment_attempts_admin_read ON payment_attempts FOR SELECT
  USING (current_setting('app.is_admin', true) = 'true');
CREATE POLICY payment_attempts_admin_reconcile ON payment_attempts FOR UPDATE
  USING (current_setting('app.is_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_admin', true) = 'true');
CREATE POLICY listings_admin_read ON listings FOR SELECT
  USING (current_setting('app.is_admin', true) = 'true');

CREATE POLICY payment_attempts_provider_lookup ON payment_attempts FOR SELECT
  USING (provider_reference_id = current_setting('app.provider_reference_id', true));
CREATE POLICY payment_attempts_public_booking_lookup ON payment_attempts FOR SELECT
  USING (booking_id::text = current_setting('app.public_booking_id', true));

CREATE POLICY bookings_public_status_lookup ON bookings FOR SELECT
  USING (id::text = current_setting('app.public_booking_id', true));

CREATE POLICY refund_requests_admin_read ON refund_requests FOR SELECT
  USING (current_setting('app.is_admin', true) = 'true');
CREATE POLICY refund_requests_admin_update ON refund_requests FOR UPDATE
  USING (current_setting('app.is_admin', true) = 'true')
  WITH CHECK (current_setting('app.is_admin', true) = 'true');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jadwalin_app') THEN
    GRANT SELECT, INSERT, UPDATE ON business_applications TO jadwalin_app;
    GRANT INSERT ON categories, listings, schedules TO jadwalin_app;
    GRANT SELECT, INSERT, UPDATE ON tenants, tenant_users, bookings, payment_attempts,
      booking_events, payment_split_events, refund_requests TO jadwalin_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO jadwalin_app;
  END IF;
END $$;
