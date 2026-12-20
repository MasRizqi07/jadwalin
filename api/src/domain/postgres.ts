import { Pool } from 'pg';
import type {
  AdminOutboxRecord, AdminOverview, AdminTenant, AvailabilitySlot, BookingReceipt,
  BusinessApplication, CheckoutCustomer, CheckoutIntent, CreatedHold, DiscoveryFilters,
  Listing, ListingStatus, OutboxEvent, PaymentReconciliation, RefundRequest, Review,
  TenantBooking, TenantBookingFilters, TenantLedger, TenantListing, TenantMembership,
  TenantStaffMember, TenantStatus
} from './types.js';

export type * from './types.js';

export class DatabaseUnavailable extends Error {
  constructor(message = 'PostgreSQL is not configured') {
    super(message);
    this.name = 'DatabaseUnavailable';
  }
}

export interface JadwalinRepository {
  healthCheck(): Promise<void>;
  discover(filters: DiscoveryFilters): Promise<Listing[]>;
  discoverMeta?(filters: DiscoveryFilters): Promise<{ total: number; categories: string[]; areas: string[] }>;
  listCategories?(city: string): Promise<string[]>;
  availability(listingId: string, from: Date, to: Date): Promise<AvailabilitySlot[]>;
  createHold(listingId: string, slotId: string): Promise<CreatedHold>;
  createCheckoutIntent(input: { holdId: string; tenantId: string; customer: CheckoutCustomer; commissionIdr: number; minimumAmountIdr: number }): Promise<CheckoutIntent>;
  saveCheckoutSession(tenantId: string, bookingId: string, sessionId: string, checkoutUrl: string): Promise<void>;
  getCheckoutStatus(bookingId: string): Promise<{ bookingStatus: string; paymentStatus: string; splitStatus: string; bookingCode?: string } | undefined>;
  lookupBooking?(bookingCodeOrId: string, customerEmail: string): Promise<BookingReceipt | undefined>;
  listReviews?(listingId: string): Promise<Review[]>;
  createReview?(input: { bookingId: string; customerEmail: string; rating: number; comment: string }): Promise<Review | undefined>;
  recordPaymentWebhook(input: { referenceId: string; paymentId: string; businessId: string; amountIdr: number; success: boolean }): Promise<'recorded' | 'duplicate' | 'not_found'>;
  recordSplitWebhook(input: { referenceId: string; splitId: string; businessId: string; sourceAccountId: string; destinationAccountId: string; splitRuleId: string; status: 'COMPLETED' | 'FAILED'; payload: unknown }): Promise<'recorded' | 'duplicate' | 'not_found'>;
  listTenantMemberships(principalId: string): Promise<TenantMembership[]>;
  getTenantBookings(principalId: string, tenantId: string, filters?: TenantBookingFilters): Promise<TenantBooking[]>;
  updateTenantBookingStatus?(input: { principalId: string; tenantId: string; bookingId: string; status: 'completed' | 'no_show' }): Promise<boolean>;
  getTenantLedger?(principalId: string, tenantId: string): Promise<TenantLedger>;
  getTenantListings(principalId: string, tenantId: string): Promise<TenantListing[]>;
  createTenantListing(input: {
    principalId: string; tenantId: string; name: string; category: string; city: string; area: string;
    description: string; durationMinutes: number; priceIdr: number;
  }): Promise<TenantListing>;
  updateTenantListing?(input: {
    principalId: string; tenantId: string; listingId: string; name?: string; category?: string;
    area?: string; description?: string; durationMinutes?: number; priceIdr?: number; status?: ListingStatus;
  }): Promise<TenantListing | undefined>;
  addTenantAvailability(input: {
    principalId: string; tenantId: string; listingId: string; startsAt: Date[];
  }): Promise<AvailabilitySlot[]>;
  deleteTenantAvailability?(input: { principalId: string; tenantId: string; listingId: string; slotId: string }): Promise<boolean>;
  listTenantStaff?(principalId: string, tenantId: string): Promise<TenantStaffMember[]>;
  addTenantStaff?(input: { principalId: string; tenantId: string; memberPrincipalId: string; role: 'owner' | 'staff' }): Promise<TenantStaffMember>;
  removeTenantStaff?(input: { principalId: string; tenantId: string; memberPrincipalId: string }): Promise<boolean>;
  createBusinessApplication(input: Omit<BusinessApplication, 'id' | 'status' | 'submittedAt' | 'reviewNotes'> & { principalId: string }): Promise<BusinessApplication>;
  getOwnBusinessApplication(principalId: string): Promise<BusinessApplication | undefined>;
  listBusinessApplications(statusFilter?: 'pending_review' | 'approved' | 'rejected' | 'all'): Promise<BusinessApplication[]>;
  reviewBusinessApplication(input: { id: string; adminId: string; decision: 'approved' | 'rejected'; xenditAccountId?: string; notes?: string }): Promise<BusinessApplication | undefined>;
  createRefundRequest(bookingId: string, reason: string, customerEmail: string): Promise<RefundRequest | undefined>;
  listRefundRequests(statusFilter?: 'open' | 'resolved' | 'all'): Promise<RefundRequest[]>;
  resolveRefundRequest(input: { id: string; adminId: string; decision: 'refunded' | 'rejected'; notes: string }): Promise<boolean>;
  listPaymentReconciliations(): Promise<PaymentReconciliation[]>;
  resolvePaymentReconciliation(input: { paymentAttemptId: string; adminId: string; notes: string }): Promise<boolean>;
  getAdminOverview?(): Promise<AdminOverview>;
  listAdminTenants?(): Promise<AdminTenant[]>;
  updateAdminTenantStatus?(input: { tenantId: string; adminId: string; status: TenantStatus; reason?: string }): Promise<AdminTenant | undefined>;
  listAdminOutbox?(): Promise<AdminOutboxRecord[]>;
  requeueOutboxItem?(id: string): Promise<boolean>;
  expireStaleBookingsAndHolds(): Promise<{ expiredBookings: number; deletedHolds: number }>;
  claimOutboxBatch(limit: number): Promise<OutboxEvent[]>;
  markOutboxPublished(id: string): Promise<void>;
  releaseOutboxPublication(id: string): Promise<void>;
  claimOutboxDelivery(id: string): Promise<'claimed' | 'busy' | 'delivered' | 'not_found'>;
  markOutboxDelivered(id: string): Promise<void>;
  releaseOutboxDelivery(id: string): Promise<void>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local[0] ?? '*' : `${local.slice(0, 2)}***`;
  return `${visible}@${domain}`;
}

function discoveryOrderClause(sort: DiscoveryFilters['sort']): string {
  switch (sort) {
    case 'price_asc': return 'l.price_idr ASC, l.name ASC';
    case 'price_desc': return 'l.price_idr DESC, l.name ASC';
    case 'newest': return 'l.created_at DESC, l.name ASC';
    case 'rating': return 'average_rating DESC NULLS LAST, review_count DESC, l.name ASC';
    default: return 'l.name ASC';
  }
}

export class PostgresRepository implements JadwalinRepository {
  private readonly pool: Pool;

  constructor(connectionString = process.env.JADWALIN_DATABASE_URL) {
    if (!connectionString) throw new DatabaseUnavailable();
    this.pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 10_000 });
  }

  async healthCheck() {
    await this.pool.query('SELECT 1');
  }

  private async assertTenantRole(
    client: import('pg').PoolClient,
    principalId: string,
    tenantId: string,
    allowedRoles: Array<'owner' | 'staff'> = ['owner', 'staff']
  ): Promise<'owner' | 'staff'> {
    await client.query("SELECT set_config('app.principal_id', $1, true)", [principalId]);
    const membership = await client.query<{ role: 'owner' | 'staff' }>(
      'SELECT role FROM tenant_users WHERE principal_id = $1 AND tenant_id = $2::uuid',
      [principalId, tenantId]
    );
    if (!membership.rowCount) throw new Error('tenant_membership_required');
    const role = membership.rows[0]!.role;
    if (!allowedRoles.includes(role)) throw new Error('tenant_owner_required');
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    return role;
  }

  async discover(filters: DiscoveryFilters): Promise<Listing[]> {
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.max(1, Math.min(50, filters.limit ?? 24));
    const offset = (page - 1) * limit;
    const orderBy = discoveryOrderClause(filters.sort);

    const result = await this.pool.query<{
      id: string; tenant_id: string; name: string; category: string; city: string; area: string;
      description: string; duration_minutes: number; price_idr: string; is_demo: boolean;
      average_rating: string | null; review_count: string;
    }>(
      `SELECT l.id, l.tenant_id, l.name, c.name AS category, l.city, l.area, l.description,
              l.duration_minutes, l.price_idr, l.is_demo,
              ROUND(AVG(r.rating)::numeric, 1) AS average_rating,
              COUNT(r.id) AS review_count
         FROM listings l
         JOIN categories c ON c.id = l.category_id
         JOIN tenants t ON t.id = l.tenant_id
         LEFT JOIN reviews r ON r.listing_id = l.id
        WHERE l.status = 'active' AND t.status = 'active'
          AND l.city ILIKE $1
          AND ($2::text IS NULL OR c.name = $2)
          AND ($3::text IS NULL OR l.area ILIKE $3)
          AND ($4::text IS NULL OR (l.name || ' ' || c.name || ' ' || l.area || ' ' || l.description) ILIKE $4)
          AND ($5::uuid IS NULL OR l.id = $5::uuid)
          AND ($6::bigint IS NULL OR l.price_idr >= $6::bigint)
          AND ($7::bigint IS NULL OR l.price_idr <= $7::bigint)
        GROUP BY l.id, c.name
        ORDER BY ${orderBy}
        LIMIT $8 OFFSET $9`,
      [
        filters.city,
        filters.category ?? null,
        filters.area ?? null,
        filters.q ? `%${filters.q}%` : null,
        filters.id ?? null,
        filters.minPrice ?? null,
        filters.maxPrice ?? null,
        limit,
        offset
      ]
    );
    return result.rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      name: row.name,
      category: row.category,
      city: row.city,
      area: row.area,
      description: row.description,
      durationMinutes: row.duration_minutes,
      priceIdr: Number(row.price_idr),
      demo: row.is_demo,
      averageRating: row.average_rating === null ? null : Number(row.average_rating),
      reviewCount: Number(row.review_count)
    }));
  }

  async discoverMeta(filters: DiscoveryFilters): Promise<{ total: number; categories: string[]; areas: string[] }> {
    const [countRes, catRes, areaRes] = await Promise.all([
      this.pool.query<{ total: string }>(
        `SELECT COUNT(*) AS total
           FROM listings l
           JOIN categories c ON c.id = l.category_id
           JOIN tenants t ON t.id = l.tenant_id
          WHERE l.status = 'active' AND t.status = 'active'
            AND l.city ILIKE $1
            AND ($2::text IS NULL OR c.name = $2)
            AND ($3::text IS NULL OR l.area ILIKE $3)
            AND ($4::text IS NULL OR (l.name || ' ' || c.name || ' ' || l.area || ' ' || l.description) ILIKE $4)
            AND ($5::uuid IS NULL OR l.id = $5::uuid)
            AND ($6::bigint IS NULL OR l.price_idr >= $6::bigint)
            AND ($7::bigint IS NULL OR l.price_idr <= $7::bigint)`,
        [
          filters.city,
          filters.category ?? null,
          filters.area ?? null,
          filters.q ? `%${filters.q}%` : null,
          filters.id ?? null,
          filters.minPrice ?? null,
          filters.maxPrice ?? null
        ]
      ),
      this.listCategories(filters.city),
      this.pool.query<{ area: string }>(
        `SELECT DISTINCT l.area
           FROM listings l
           JOIN tenants t ON t.id = l.tenant_id
          WHERE l.status = 'active' AND t.status = 'active' AND l.city ILIKE $1
          ORDER BY l.area
          LIMIT 100`,
        [filters.city]
      )
    ]);
    return {
      total: Number(countRes.rows[0]?.total ?? 0),
      categories: catRes,
      areas: areaRes.rows.map((row) => row.area)
    };
  }

  async listCategories(city: string): Promise<string[]> {
    const result = await this.pool.query<{ name: string }>(
      `SELECT DISTINCT c.name
         FROM listings l
         JOIN categories c ON c.id = l.category_id
         JOIN tenants t ON t.id = l.tenant_id
        WHERE l.status = 'active' AND t.status = 'active'
          AND l.city ILIKE $1
        ORDER BY c.name
        LIMIT 100`,
      [city]
    );
    return result.rows.map((row) => row.name);
  }

  async availability(listingId: string, from: Date, to: Date): Promise<AvailabilitySlot[]> {
    const result = await this.pool.query<{ id: string; starts_at: Date; ends_at: Date }>(
      `SELECT id, starts_at, ends_at
         FROM public_available_slots
        WHERE listing_id = $1::uuid AND starts_at >= $2 AND starts_at < $3
        ORDER BY starts_at
        LIMIT 200`,
      [listingId, from, to]
    );
    return result.rows.map((row) => ({
      id: row.id,
      startAt: new Date(row.starts_at).toISOString(),
      endAt: new Date(row.ends_at).toISOString()
    }));
  }

  async createHold(listingId: string, slotId: string): Promise<CreatedHold> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const publicSlot = await client.query<{ tenant_id: string }>(
        `SELECT tenant_id FROM public_available_slots
          WHERE id = $1::uuid AND listing_id = $2::uuid`,
        [slotId, listingId]
      );
      if (!publicSlot.rowCount) throw new Error('slot_unavailable');
      const tenantId = publicSlot.rows[0]!.tenant_id;
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
      const slot = await client.query<{ tenant_id: string; listing_id: string; starts_at: Date; ends_at: Date; price_idr: string }>(
        `SELECT s.tenant_id, s.listing_id, s.starts_at, s.ends_at, l.price_idr
           FROM schedules s
           JOIN listings l ON l.id = s.listing_id AND l.tenant_id = s.tenant_id
           JOIN tenants t ON t.id = s.tenant_id
          WHERE s.id = $1::uuid AND s.listing_id = $2::uuid AND s.tenant_id = $3::uuid
            AND l.status = 'active' AND t.status = 'active' AND s.starts_at > now()
          FOR UPDATE OF s`,
        [slotId, listingId, tenantId]
      );
      if (!slot.rowCount) throw new Error('slot_unavailable');
      const selected = slot.rows[0]!;
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`${selected.listing_id}:${new Date(selected.starts_at).toISOString()}`]
      );
      await client.query(
        'DELETE FROM slot_holds WHERE listing_id = $1::uuid AND slot_start = $2 AND expires_at <= now()',
        [listingId, selected.starts_at]
      );
      // Release abandoned unpaid checkout intents whose payment window already expired.
      const expiredRows = await client.query<{ id: string }>(
        `UPDATE bookings
            SET status = 'expired'
          WHERE listing_id = $1::uuid AND slot_start = $2
            AND status = 'pending_payment' AND checkout_expires_at IS NOT NULL AND checkout_expires_at <= now()
          RETURNING id`,
        [listingId, selected.starts_at]
      );
      for (const expired of expiredRows.rows) {
        await client.query(
          `INSERT INTO booking_events (tenant_id, booking_id, event_type, from_status, to_status, details)
           VALUES ($1::uuid, $2::uuid, 'checkout_expired', 'pending_payment', 'expired', '{}'::jsonb)`,
          [tenantId, expired.id]
        );
      }

      const occupied = await client.query(
        `SELECT 1 FROM slot_holds
          WHERE listing_id = $1::uuid AND slot_start = $2 AND expires_at > now()
        UNION ALL
        SELECT 1 FROM bookings
          WHERE listing_id = $1::uuid AND slot_start = $2
            AND status IN ('held', 'pending_payment', 'confirmed', 'completed')
        LIMIT 1`,
        [listingId, selected.starts_at]
      );
      if (occupied.rowCount) throw new Error('slot_unavailable');

      const inserted = await client.query<{ id: string; expires_at: Date }>(
        `INSERT INTO slot_holds (tenant_id, listing_id, slot_start, slot_end, price_idr, expires_at)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, now() + interval '10 minutes')
         RETURNING id, expires_at`,
        [selected.tenant_id, listingId, selected.starts_at, selected.ends_at, selected.price_idr]
      );
      await client.query('COMMIT');
      return {
        id: inserted.rows[0]!.id,
        expiresAt: new Date(inserted.rows[0]!.expires_at).toISOString(),
        tenantId
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createCheckoutIntent(input: { holdId: string; tenantId: string; customer: CheckoutCustomer; commissionIdr: number; minimumAmountIdr: number }): Promise<CheckoutIntent> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantId]);
      const selected = await client.query<{
        tenant_id: string; listing_id: string; listing_name: string; price_idr: string;
        xendit_account_id: string | null;
      }>(
        `SELECT h.tenant_id, h.listing_id, l.name AS listing_name, h.price_idr, t.xendit_account_id
           FROM slot_holds h
           JOIN listings l ON l.id = h.listing_id AND l.tenant_id = h.tenant_id
           JOIN tenants t ON t.id = h.tenant_id
          WHERE h.id = $1::uuid AND h.tenant_id = $2::uuid
            AND h.expires_at > now() AND l.status = 'active' AND t.status = 'active'
          FOR UPDATE OF h`,
        [input.holdId, input.tenantId]
      );
      if (!selected.rowCount) throw new Error('hold_expired_or_invalid');
      const hold = selected.rows[0]!;
      if (!hold.xendit_account_id) throw new Error('merchant_payment_not_configured');
      if (Number(hold.price_idr) < input.minimumAmountIdr) throw new Error('booking_below_payment_minimum');

      const previous = await client.query<{
        id: string; booking_code: string; tenant_id: string; price_idr: string;
        provider_session_id: string | null; checkout_url: string | null;
        provider_reference_id: string; merchant_account_id: string;
      }>(
        `SELECT b.id, b.booking_code, b.tenant_id, b.price_idr, p.provider_session_id, p.checkout_url,
                p.provider_reference_id, p.merchant_account_id
           FROM bookings b
           JOIN payment_attempts p ON p.booking_id = b.id AND p.tenant_id = b.tenant_id
          WHERE b.hold_id = $1::uuid AND p.provider = 'xendit'
          FOR UPDATE OF b, p`,
        [input.holdId]
      );
      if (previous.rowCount) {
        const row = previous.rows[0]!;
        await client.query('COMMIT');
        return {
          bookingId: row.id,
          bookingCode: row.booking_code,
          tenantId: row.tenant_id,
          amountIdr: Number(row.price_idr),
          merchantAccountId: row.merchant_account_id,
          serviceName: hold.listing_name,
          customer: input.customer,
          sessionId: row.provider_session_id ?? undefined,
          checkoutUrl: row.checkout_url ?? undefined
        };
      }

      const holdDetails = await client.query<{ slot_start: Date; slot_end: Date }>(
        'SELECT slot_start, slot_end FROM slot_holds WHERE id = $1::uuid AND tenant_id = $2::uuid',
        [input.holdId, input.tenantId]
      );
      if (!holdDetails.rowCount) throw new Error('hold_expired_or_invalid');
      const booking = await client.query<{ id: string; booking_code: string }>(
        `INSERT INTO bookings
          (tenant_id, listing_id, customer_name, customer_phone, customer_email, status, slot_start, slot_end, hold_id, price_idr, commission_idr, booking_code, checkout_expires_at)
         VALUES (
           $1::uuid, $2::uuid, $3, $4, $5, 'pending_payment', $6, $7, $8::uuid, $9, $10,
           'JDL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
           now() + interval '30 minutes'
         )
         RETURNING id, booking_code`,
        [input.tenantId, hold.listing_id, input.customer.name, input.customer.phone, input.customer.email,
          holdDetails.rows[0]!.slot_start, holdDetails.rows[0]!.slot_end, input.holdId, hold.price_idr, input.commissionIdr]
      );
      const bookingId = booking.rows[0]!.id;
      const bookingCode = booking.rows[0]!.booking_code;
      await client.query(
        `INSERT INTO payment_attempts
          (tenant_id, booking_id, status, provider, amount_idr, provider_reference_id, merchant_account_id)
         VALUES ($1::uuid, $2::uuid, 'pending', 'xendit', $3, $2, $4)`,
        [input.tenantId, bookingId, hold.price_idr, hold.xendit_account_id]
      );
      await client.query(
        `INSERT INTO booking_events (tenant_id, booking_id, event_type, from_status, to_status, details)
         VALUES ($1::uuid, $2::uuid, 'checkout_started', 'held', 'pending_payment', jsonb_build_object('hold_id', $3::text))`,
        [input.tenantId, bookingId, input.holdId]
      );
      await client.query('COMMIT');
      return {
        bookingId,
        bookingCode,
        tenantId: input.tenantId,
        amountIdr: Number(hold.price_idr),
        merchantAccountId: hold.xendit_account_id,
        serviceName: hold.listing_name,
        customer: input.customer
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async saveCheckoutSession(tenantId: string, bookingId: string, sessionId: string, checkoutUrl: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
      const updated = await client.query(
        `UPDATE payment_attempts
            SET provider_session_id = COALESCE(provider_session_id, $3),
                checkout_url = COALESCE(checkout_url, $4),
                updated_at = now()
          WHERE tenant_id = $1::uuid AND booking_id = $2::uuid AND provider = 'xendit'`,
        [tenantId, bookingId, sessionId, checkoutUrl]
      );
      if (!updated.rowCount) throw new Error('payment_attempt_not_found');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getCheckoutStatus(bookingId: string): Promise<{ bookingStatus: string; paymentStatus: string; splitStatus: string; bookingCode?: string } | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.public_booking_id', $1, true)", [bookingId]);
      const result = await client.query<{ booking_status: string; payment_status: string; split_status: string; booking_code: string }>(
        `SELECT b.status AS booking_status, p.status AS payment_status, p.split_status, b.booking_code
           FROM bookings b JOIN payment_attempts p ON p.booking_id = b.id AND p.tenant_id = b.tenant_id
          WHERE b.id = $1::uuid AND p.provider = 'xendit'`,
        [bookingId]
      );
      await client.query('COMMIT');
      const row = result.rows[0];
      return row ? {
        bookingStatus: row.booking_status,
        paymentStatus: row.payment_status,
        splitStatus: row.split_status,
        bookingCode: row.booking_code
      } : undefined;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async lookupBooking(bookingCodeOrId: string, customerEmail: string): Promise<BookingReceipt | undefined> {
    const trimmed = bookingCodeOrId.trim();
    const isUuid = UUID_REGEX.test(trimmed);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (isUuid) {
        await client.query("SELECT set_config('app.public_booking_id', $1, true)", [trimmed]);
      } else {
        await client.query("SELECT set_config('app.public_booking_code', $1, true)", [trimmed.toUpperCase()]);
      }
      const found = await client.query<{
        id: string; booking_code: string; listing_id: string; service_name: string; category: string;
        area: string; city: string; duration_minutes: number; slot_start: Date; slot_end: Date;
        price_idr: string | null; booking_status: string; payment_status: string; split_status: string;
        customer_name: string | null; customer_email: string | null; has_reviewed: boolean;
      }>(
        `SELECT b.id, b.booking_code, b.listing_id, l.name AS service_name, c.name AS category,
                l.area, l.city, l.duration_minutes, b.slot_start, b.slot_end, b.price_idr,
                b.status AS booking_status, p.status AS payment_status, p.split_status,
                b.customer_name, b.customer_email,
                EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id) AS has_reviewed
           FROM bookings b
           JOIN listings l ON l.id = b.listing_id AND l.tenant_id = b.tenant_id
           JOIN categories c ON c.id = l.category_id
           JOIN payment_attempts p ON p.booking_id = b.id AND p.tenant_id = b.tenant_id
          WHERE ${isUuid ? 'b.id = $1::uuid' : 'b.booking_code = $1'}
            AND p.provider = 'xendit'`,
        [isUuid ? trimmed : trimmed.toUpperCase()]
      );
      if (!found.rowCount) {
        await client.query('COMMIT');
        return undefined;
      }
      const row = found.rows[0]!;
      if (!row.customer_email || row.customer_email.trim().toLowerCase() !== customerEmail.trim().toLowerCase()) {
        throw new Error('booking_verification_failed');
      }
      await client.query("SELECT set_config('app.public_booking_id', $1, true)", [row.id]);
      const events = await client.query<{ event_type: string; from_status: string | null; to_status: string; created_at: Date }>(
        `SELECT event_type, from_status, to_status, created_at
           FROM booking_events
          WHERE booking_id = $1::uuid
          ORDER BY created_at ASC`,
        [row.id]
      );
      await client.query('COMMIT');
      const canReview = (row.booking_status === 'confirmed' || row.booking_status === 'completed') && !row.has_reviewed;
      return {
        bookingId: row.id,
        bookingCode: row.booking_code,
        listingId: row.listing_id,
        serviceName: row.service_name,
        category: row.category,
        area: row.area,
        city: row.city,
        durationMinutes: row.duration_minutes,
        slotStart: new Date(row.slot_start).toISOString(),
        slotEnd: new Date(row.slot_end).toISOString(),
        amountIdr: row.price_idr === null ? null : Number(row.price_idr),
        bookingStatus: row.booking_status,
        paymentStatus: row.payment_status,
        splitStatus: row.split_status,
        customerName: row.customer_name ?? '',
        canReview,
        hasReviewed: row.has_reviewed,
        events: events.rows.map((ev) => ({
          eventType: ev.event_type,
          fromStatus: ev.from_status,
          toStatus: ev.to_status,
          createdAt: new Date(ev.created_at).toISOString()
        }))
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listReviews(listingId: string): Promise<Review[]> {
    const result = await this.pool.query<{
      id: string; listing_id: string; reviewer_name: string; rating: number; comment: string; created_at: Date;
    }>(
      `SELECT id, listing_id, reviewer_name, rating, comment, created_at
         FROM reviews
        WHERE listing_id = $1::uuid
        ORDER BY created_at DESC
        LIMIT 50`,
      [listingId]
    );
    return result.rows.map((row) => ({
      id: row.id,
      listingId: row.listing_id,
      reviewerName: row.reviewer_name,
      rating: row.rating,
      comment: row.comment,
      createdAt: new Date(row.created_at).toISOString()
    }));
  }

  async createReview(input: { bookingId: string; customerEmail: string; rating: number; comment: string }): Promise<Review | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.public_booking_id', $1, true)", [input.bookingId]);
      const found = await client.query<{
        id: string; tenant_id: string; listing_id: string; status: string;
        customer_name: string | null; customer_email: string | null;
      }>(
        `SELECT id, tenant_id, listing_id, status, customer_name, customer_email
           FROM bookings
          WHERE id = $1::uuid
          FOR UPDATE`,
        [input.bookingId]
      );
      if (!found.rowCount) { await client.query('COMMIT'); return undefined; }
      const booking = found.rows[0]!;
      if (!booking.customer_email || booking.customer_email.trim().toLowerCase() !== input.customerEmail.trim().toLowerCase()) {
        throw new Error('review_verification_failed');
      }
      if (booking.status !== 'confirmed' && booking.status !== 'completed') {
        throw new Error('review_not_eligible');
      }
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [booking.tenant_id]);
      const reviewerName = (booking.customer_name?.trim().split(/\s+/)[0] || 'Pelanggan').slice(0, 40);
      const inserted = await client.query<{
        id: string; listing_id: string; reviewer_name: string; rating: number; comment: string; created_at: Date;
      }>(
        `INSERT INTO reviews (tenant_id, listing_id, booking_id, reviewer_name, rating, comment)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)
         RETURNING id, listing_id, reviewer_name, rating, comment, created_at`,
        [booking.tenant_id, booking.listing_id, booking.id, reviewerName, input.rating, input.comment]
      );
      await client.query('COMMIT');
      const row = inserted.rows[0]!;
      return {
        id: row.id,
        listingId: row.listing_id,
        reviewerName: row.reviewer_name,
        rating: row.rating,
        comment: row.comment,
        createdAt: new Date(row.created_at).toISOString()
      };
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof Error && error.message.includes('reviews_booking_id_key')) {
        throw new Error('review_already_exists');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async recordPaymentWebhook(input: { referenceId: string; paymentId: string; businessId: string; amountIdr: number; success: boolean }): Promise<'recorded' | 'duplicate' | 'not_found'> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.provider_reference_id', $1, true)", [input.referenceId]);
      const payment = await client.query<{
        tenant_id: string; booking_id: string; amount_idr: string; merchant_account_id: string; status: string;
        provider_payment_id: string | null;
      }>(
        `SELECT tenant_id, booking_id, amount_idr, merchant_account_id, status, provider_payment_id
           FROM payment_attempts WHERE provider = 'xendit' AND provider_reference_id = $1 FOR UPDATE`,
        [input.referenceId]
      );
      if (!payment.rowCount) { await client.query('COMMIT'); return 'not_found'; }
      const row = payment.rows[0]!;
      if (row.merchant_account_id !== input.businessId || Number(row.amount_idr) !== input.amountIdr) {
        throw new Error('payment_webhook_mismatch');
      }
      if (row.provider_payment_id && row.provider_payment_id !== input.paymentId) {
        throw new Error('payment_webhook_mismatch');
      }
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [row.tenant_id]);
      if (row.status === (input.success ? 'paid' : 'failed')) {
        await client.query('COMMIT');
        return 'duplicate';
      }
      const nextPaymentStatus = input.success ? 'paid' : row.status === 'paid' ? 'paid' : 'failed';
      await client.query(
        `UPDATE payment_attempts
            SET status = $3, provider_payment_id = COALESCE(provider_payment_id, $4),
                provider_event_id = COALESCE(provider_event_id, $4), updated_at = now()
          WHERE tenant_id = $1::uuid AND booking_id = $2::uuid`,
        [row.tenant_id, row.booking_id, nextPaymentStatus, input.paymentId]
      );
      const nextBookingStatus = input.success ? 'confirmed' : 'expired';
      const updated = await client.query<{ status: string; booking_code: string }>(
        `UPDATE bookings SET status = $3
          WHERE tenant_id = $1::uuid AND id = $2::uuid AND status = 'pending_payment'
          RETURNING status, booking_code`,
        [row.tenant_id, row.booking_id, nextBookingStatus]
      );
      if (updated.rowCount) {
        await client.query(
          `INSERT INTO booking_events (tenant_id, booking_id, event_type, from_status, to_status, details)
           VALUES ($1::uuid, $2::uuid, $3, 'pending_payment', $4, jsonb_build_object('payment_id', $5::text))`,
          [row.tenant_id, row.booking_id, input.success ? 'payment_confirmed' : 'payment_failed', nextBookingStatus, input.paymentId]
        );
        if (input.success) {
          await client.query(
            `INSERT INTO outbox (tenant_id, event_type, payload)
             SELECT $1::uuid, 'email.booking.confirmed',
                    jsonb_build_object(
                      'to', b.customer_email,
                      'subject', 'Pembayaran booking terverifikasi | Jadwalin',
                      'text', 'Pembayaran booking ' || b.booking_code || ' telah terverifikasi. Buka halaman Cek Pesanan di Jadwalin dengan kode tersebut untuk melihat detail jadwal.'
                    )
               FROM bookings b
              WHERE b.id = $2::uuid AND b.tenant_id = $1::uuid
                AND b.customer_email IS NOT NULL`,
            [row.tenant_id, row.booking_id]
          );
        }
      }
      await client.query('COMMIT');
      return 'recorded';
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async recordSplitWebhook(input: { referenceId: string; splitId: string; businessId: string; sourceAccountId: string; destinationAccountId: string; splitRuleId: string; status: 'COMPLETED' | 'FAILED'; payload: unknown }): Promise<'recorded' | 'duplicate' | 'not_found'> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.provider_reference_id', $1, true)", [input.referenceId]);
      const payment = await client.query<{ tenant_id: string; booking_id: string; merchant_account_id: string }>(
        `SELECT tenant_id, booking_id, merchant_account_id
           FROM payment_attempts WHERE provider = 'xendit' AND provider_reference_id = $1 FOR UPDATE`,
        [input.referenceId]
      );
      if (!payment.rowCount) { await client.query('COMMIT'); return 'not_found'; }
      const row = payment.rows[0]!;
      if (row.merchant_account_id !== input.businessId || row.merchant_account_id !== input.sourceAccountId) {
        throw new Error('split_webhook_source_mismatch');
      }
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [row.tenant_id]);
      const inserted = await client.query(
        `INSERT INTO payment_split_events (id, tenant_id, booking_id, status, payload)
         VALUES ($1, $2::uuid, $3::uuid, $4, $5::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [input.splitId, row.tenant_id, row.booking_id, input.status, JSON.stringify(input.payload)]
      );
      if (!inserted.rowCount) { await client.query('COMMIT'); return 'duplicate'; }
      await client.query(
        `UPDATE payment_attempts
            SET split_status = $3,
                reconciliation_status = CASE WHEN $3 = 'failed' THEN 'open'
                                             WHEN $3 = 'completed' AND reconciliation_status = 'open' THEN 'resolved'
                                             ELSE reconciliation_status END,
                reconciled_at = CASE WHEN $3 = 'completed' AND reconciliation_status = 'open' THEN now() ELSE reconciled_at END,
                reconciled_by = CASE WHEN $3 = 'completed' AND reconciliation_status = 'open' THEN 'xendit-webhook' ELSE reconciled_by END,
                updated_at = now()
          WHERE tenant_id = $1::uuid AND booking_id = $2::uuid`,
        [row.tenant_id, row.booking_id, input.status === 'COMPLETED' ? 'completed' : 'failed']
      );
      await client.query('COMMIT');
      return 'recorded';
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listTenantMemberships(principalId: string): Promise<TenantMembership[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.principal_id', $1, true)", [principalId]);
      const result = await client.query<{ tenant_id: string; role: 'owner' | 'staff'; name: string }>(
        `SELECT tu.tenant_id, tu.role, t.name
           FROM tenant_users tu JOIN tenants t ON t.id = tu.tenant_id
          WHERE tu.principal_id = $1 AND t.status = 'active'
          ORDER BY t.name`,
        [principalId]
      );
      await client.query('COMMIT');
      return result.rows.map((row) => ({ tenantId: row.tenant_id, role: row.role, name: row.name }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getTenantBookings(principalId: string, tenantId: string, filters: TenantBookingFilters = {}): Promise<TenantBooking[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, principalId, tenantId);
      const result = await client.query<{
        id: string; booking_code: string; listing_name: string; status: string;
        slot_start: Date; slot_end: Date; price_idr: string | null; commission_idr: string;
        payment_status: string | null; split_status: string | null;
        customer_name: string | null; customer_email: string | null; customer_phone: string | null;
      }>(
        `SELECT b.id, b.booking_code, l.name AS listing_name, b.status,
                b.slot_start, b.slot_end, b.price_idr, b.commission_idr,
                p.status AS payment_status, p.split_status,
                b.customer_name, b.customer_email, b.customer_phone
           FROM bookings b
           JOIN listings l ON l.id = b.listing_id AND l.tenant_id = b.tenant_id
           LEFT JOIN payment_attempts p ON p.booking_id = b.id AND p.tenant_id = b.tenant_id AND p.provider = 'xendit'
          WHERE b.tenant_id = $1::uuid
            AND ($2::text IS NULL OR b.status = $2)
            AND ($3::text IS NULL OR (b.booking_code || ' ' || COALESCE(b.customer_name, '') || ' ' || l.name) ILIKE $3)
            AND ($4::timestamptz IS NULL OR b.slot_start >= $4)
            AND ($5::timestamptz IS NULL OR b.slot_start <= $5)
          ORDER BY b.slot_start DESC
          LIMIT 200`,
        [tenantId, filters.status ?? null, filters.q ? `%${filters.q}%` : null, filters.from ?? null, filters.to ?? null]
      );
      await client.query('COMMIT');
      return result.rows.map((row) => ({
        id: row.id,
        bookingCode: row.booking_code,
        serviceName: row.listing_name,
        status: row.status,
        slotStart: new Date(row.slot_start).toISOString(),
        slotEnd: new Date(row.slot_end).toISOString(),
        amountIdr: row.price_idr === null ? null : Number(row.price_idr),
        commissionIdr: Number(row.commission_idr),
        paymentStatus: row.payment_status ?? 'pending',
        splitStatus: row.split_status ?? 'not_started',
        customerName: row.customer_name ?? '',
        customerEmail: row.customer_email ?? '',
        customerPhone: row.customer_phone ?? ''
      }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateTenantBookingStatus(input: {
    principalId: string; tenantId: string; bookingId: string; status: 'completed' | 'no_show';
  }): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, input.principalId, input.tenantId);
      const updated = await client.query<{ id: string }>(
        `UPDATE bookings
            SET status = $3
          WHERE tenant_id = $1::uuid AND id = $2::uuid AND status = 'confirmed'
          RETURNING id`,
        [input.tenantId, input.bookingId, input.status]
      );
      if (!updated.rowCount) {
        await client.query('COMMIT');
        return false;
      }
      await client.query(
        `INSERT INTO booking_events (tenant_id, booking_id, event_type, from_status, to_status, actor_principal_id)
         VALUES ($1::uuid, $2::uuid, $3, 'confirmed', $4, $5)`,
        [input.tenantId, input.bookingId, `booking_${input.status}`, input.status, input.principalId]
      );
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getTenantLedger(principalId: string, tenantId: string): Promise<TenantLedger> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, principalId, tenantId);
      const result = await client.query<{
        paid_count: string; gross_idr: string; commission_idr: string;
        split_completed: string; split_failed: string; refunded_count: string;
      }>(
        `SELECT
            COUNT(*) FILTER (WHERE p.status = 'paid') AS paid_count,
            COALESCE(SUM(p.amount_idr) FILTER (WHERE p.status = 'paid'), 0) AS gross_idr,
            COALESCE(SUM(b.commission_idr) FILTER (WHERE p.status = 'paid'), 0) AS commission_idr,
            COUNT(*) FILTER (WHERE p.status = 'paid' AND p.split_status = 'completed') AS split_completed,
            COUNT(*) FILTER (WHERE p.status = 'paid' AND p.split_status = 'failed') AS split_failed,
            COUNT(*) FILTER (WHERE p.status = 'refunded') AS refunded_count
           FROM payment_attempts p
           JOIN bookings b ON b.id = p.booking_id AND b.tenant_id = p.tenant_id
          WHERE p.tenant_id = $1::uuid AND p.provider = 'xendit'`,
        [tenantId]
      );
      await client.query('COMMIT');
      const row = result.rows[0]!;
      const gross = Number(row.gross_idr);
      const commission = Number(row.commission_idr);
      return {
        paidBookingsCount: Number(row.paid_count),
        grossRevenueIdr: gross,
        platformCommissionIdr: commission,
        netMerchantBeforeFeesIdr: Math.max(0, gross - commission),
        splitCompletedCount: Number(row.split_completed),
        splitFailedCount: Number(row.split_failed),
        refundedCount: Number(row.refunded_count)
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getTenantListings(principalId: string, tenantId: string): Promise<TenantListing[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, principalId, tenantId);
      const result = await client.query<{
        id: string; tenant_id: string; name: string; category: string; city: string; area: string;
        description: string; duration_minutes: number; price_idr: string; status: ListingStatus;
        average_rating: string | null; review_count: string;
      }>(
        `SELECT l.id, l.tenant_id, l.name, c.name AS category, l.city, l.area, l.description,
                l.duration_minutes, l.price_idr, l.status,
                ROUND(AVG(r.rating)::numeric, 1) AS average_rating,
                COUNT(r.id) AS review_count
           FROM listings l
           JOIN categories c ON c.id = l.category_id
           LEFT JOIN reviews r ON r.listing_id = l.id
          WHERE l.tenant_id = $1::uuid AND l.status IN ('active', 'paused', 'archived')
          GROUP BY l.id, c.name
          ORDER BY l.created_at DESC`,
        [tenantId]
      );
      await client.query('COMMIT');
      return result.rows.map((row) => ({
        id: row.id,
        tenantId: row.tenant_id,
        name: row.name,
        category: row.category,
        city: row.city,
        area: row.area,
        description: row.description,
        durationMinutes: row.duration_minutes,
        priceIdr: Number(row.price_idr),
        status: row.status,
        averageRating: row.average_rating === null ? null : Number(row.average_rating),
        reviewCount: Number(row.review_count)
      }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createTenantListing(input: {
    principalId: string; tenantId: string; name: string; category: string; city: string; area: string;
    description: string; durationMinutes: number; priceIdr: number;
  }): Promise<TenantListing> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, input.principalId, input.tenantId, ['owner']);
      let category = await client.query<{ id: string }>(
        `INSERT INTO categories (name) VALUES ($1)
         ON CONFLICT (name) DO NOTHING
         RETURNING id`,
        [input.category]
      );
      if (!category.rowCount) {
        category = await client.query<{ id: string }>('SELECT id FROM categories WHERE name = $1', [input.category]);
      }
      const result = await client.query<{
        id: string; tenant_id: string; name: string; city: string; area: string;
        description: string; duration_minutes: number; price_idr: string; status: ListingStatus;
      }>(
        `INSERT INTO listings
          (tenant_id, category_id, name, city, area, description, duration_minutes, price_idr, is_demo, status)
         SELECT $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, false, 'active'
          WHERE EXISTS (SELECT 1 FROM tenants WHERE id = $1::uuid AND status = 'active')
         RETURNING id, tenant_id, name, city, area, description, duration_minutes, price_idr, status`,
        [input.tenantId, category.rows[0]!.id, input.name, input.city, input.area,
          input.description, input.durationMinutes, input.priceIdr]
      );
      if (!result.rowCount) throw new Error('tenant_not_active');
      await client.query('COMMIT');
      const row = result.rows[0]!;
      return {
        id: row.id, tenantId: row.tenant_id, name: row.name, category: input.category,
        city: row.city, area: row.area, description: row.description,
        durationMinutes: row.duration_minutes, priceIdr: Number(row.price_idr),
        status: row.status, averageRating: null, reviewCount: 0
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateTenantListing(input: {
    principalId: string; tenantId: string; listingId: string; name?: string; category?: string;
    area?: string; description?: string; durationMinutes?: number; priceIdr?: number; status?: ListingStatus;
  }): Promise<TenantListing | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, input.principalId, input.tenantId, ['owner']);
      let categoryId: string | null = null;
      if (input.category) {
        let cat = await client.query<{ id: string }>(
          `INSERT INTO categories (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING id`,
          [input.category]
        );
        if (!cat.rowCount) {
          cat = await client.query<{ id: string }>('SELECT id FROM categories WHERE name = $1', [input.category]);
        }
        categoryId = cat.rows[0]!.id;
      }
      const updated = await client.query<{
        id: string; tenant_id: string; name: string; category: string; city: string; area: string;
        description: string; duration_minutes: number; price_idr: string; status: ListingStatus;
      }>(
        `UPDATE listings l
            SET name = COALESCE($3, l.name),
                category_id = COALESCE($4::uuid, l.category_id),
                area = COALESCE($5, l.area),
                description = COALESCE($6, l.description),
                duration_minutes = COALESCE($7, l.duration_minutes),
                price_idr = COALESCE($8, l.price_idr),
                status = COALESCE($9, l.status),
                updated_at = now()
           FROM categories c
          WHERE l.id = $2::uuid AND l.tenant_id = $1::uuid
            AND c.id = COALESCE($4::uuid, l.category_id)
          RETURNING l.id, l.tenant_id, l.name, c.name AS category, l.city, l.area, l.description,
                    l.duration_minutes, l.price_idr, l.status`,
        [
          input.tenantId, input.listingId, input.name ?? null, categoryId, input.area ?? null,
          input.description ?? null, input.durationMinutes ?? null, input.priceIdr ?? null, input.status ?? null
        ]
      );
      await client.query('COMMIT');
      const row = updated.rows[0];
      return row ? {
        id: row.id, tenantId: row.tenant_id, name: row.name, category: row.category,
        city: row.city, area: row.area, description: row.description,
        durationMinutes: row.duration_minutes, priceIdr: Number(row.price_idr),
        status: row.status, averageRating: null, reviewCount: 0
      } : undefined;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async addTenantAvailability(input: {
    principalId: string; tenantId: string; listingId: string; startsAt: Date[];
  }): Promise<AvailabilitySlot[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, input.principalId, input.tenantId);
      const selected = await client.query<{ duration_minutes: number }>(
        `SELECT duration_minutes FROM listings
          WHERE id = $1::uuid AND tenant_id = $2::uuid AND status = 'active'
          FOR UPDATE`,
        [input.listingId, input.tenantId]
      );
      if (!selected.rowCount) throw new Error('listing_not_found');
      const durationMinutes = selected.rows[0]!.duration_minutes;
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [input.listingId]);
      const created: AvailabilitySlot[] = [];
      for (const startAt of input.startsAt) {
        if (startAt.getTime() <= Date.now() || startAt.getTime() > Date.now() + 60 * 86400000) {
          throw new Error('schedule_start_invalid');
        }
        const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);
        const conflict = await client.query(
          `SELECT 1 FROM schedules
            WHERE listing_id = $1::uuid AND starts_at < $3 AND ends_at > $2
            LIMIT 1`,
          [input.listingId, startAt, endAt]
        );
        if (conflict.rowCount) throw new Error('schedule_slot_conflict');
        const result = await client.query<{ id: string; starts_at: Date; ends_at: Date }>(
          `INSERT INTO schedules (tenant_id, listing_id, starts_at, ends_at)
           VALUES ($1::uuid, $2::uuid, $3, $4)
           RETURNING id, starts_at, ends_at`,
          [input.tenantId, input.listingId, startAt, endAt]
        );
        const row = result.rows[0]!;
        created.push({ id: row.id, startAt: new Date(row.starts_at).toISOString(), endAt: new Date(row.ends_at).toISOString() });
      }
      await client.query('COMMIT');
      return created;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteTenantAvailability(input: { principalId: string; tenantId: string; listingId: string; slotId: string }): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, input.principalId, input.tenantId);
      const slot = await client.query<{ starts_at: Date }>(
        `SELECT starts_at FROM schedules
          WHERE id = $1::uuid AND listing_id = $2::uuid AND tenant_id = $3::uuid
          FOR UPDATE`,
        [input.slotId, input.listingId, input.tenantId]
      );
      if (!slot.rowCount) { await client.query('COMMIT'); return false; }
      const occupied = await client.query(
        `SELECT 1 FROM slot_holds WHERE listing_id = $1::uuid AND slot_start = $2 AND expires_at > now()
         UNION ALL
         SELECT 1 FROM bookings WHERE listing_id = $1::uuid AND slot_start = $2 AND status IN ('held', 'pending_payment', 'confirmed')
         LIMIT 1`,
        [input.listingId, slot.rows[0]!.starts_at]
      );
      if (occupied.rowCount) throw new Error('slot_already_booked');
      await client.query('DELETE FROM schedules WHERE id = $1::uuid AND tenant_id = $2::uuid', [input.slotId, input.tenantId]);
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listTenantStaff(principalId: string, tenantId: string): Promise<TenantStaffMember[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, principalId, tenantId, ['owner']);
      const result = await client.query<{ principal_id: string; role: 'owner' | 'staff' }>(
        `SELECT principal_id, role FROM tenant_users WHERE tenant_id = $1::uuid ORDER BY role, principal_id`,
        [tenantId]
      );
      await client.query('COMMIT');
      return result.rows.map((row) => ({ principalId: row.principal_id, role: row.role }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async addTenantStaff(input: { principalId: string; tenantId: string; memberPrincipalId: string; role: 'owner' | 'staff' }): Promise<TenantStaffMember> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, input.principalId, input.tenantId, ['owner']);
      const result = await client.query<{ principal_id: string; role: 'owner' | 'staff' }>(
        `INSERT INTO tenant_users (tenant_id, principal_id, role)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (tenant_id, principal_id) DO UPDATE SET role = EXCLUDED.role
         RETURNING principal_id, role`,
        [input.tenantId, input.memberPrincipalId, input.role]
      );
      await client.query('COMMIT');
      return { principalId: result.rows[0]!.principal_id, role: result.rows[0]!.role };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async removeTenantStaff(input: { principalId: string; tenantId: string; memberPrincipalId: string }): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.assertTenantRole(client, input.principalId, input.tenantId, ['owner']);
      const target = await client.query<{ role: 'owner' | 'staff' }>(
        `SELECT role FROM tenant_users WHERE tenant_id = $1::uuid AND principal_id = $2 FOR UPDATE`,
        [input.tenantId, input.memberPrincipalId]
      );
      if (!target.rowCount) { await client.query('COMMIT'); return false; }
      if (target.rows[0]!.role === 'owner') {
        const owners = await client.query<{ count: string }>(
          `SELECT COUNT(*) AS count FROM tenant_users WHERE tenant_id = $1::uuid AND role = 'owner'`,
          [input.tenantId]
        );
        if (Number(owners.rows[0]!.count) <= 1) throw new Error('last_owner_required');
      }
      await client.query(
        `DELETE FROM tenant_users WHERE tenant_id = $1::uuid AND principal_id = $2`,
        [input.tenantId, input.memberPrincipalId]
      );
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createBusinessApplication(input: {
    principalId: string; businessName: string; category: string; city: string; area: string;
    description: string; contactEmail: string; contactPhone: string;
  }): Promise<BusinessApplication> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.principal_id', $1, true)", [input.principalId]);
      const result = await client.query<{
        id: string; business_name: string; category: string; city: string; area: string;
        description: string; contact_email: string; contact_phone: string; status: BusinessApplication['status']; submitted_at: Date;
      }>(
        `INSERT INTO business_applications
          (principal_id, business_name, category, city, area, description, contact_email, contact_phone)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, business_name, category, city, area, description, contact_email, contact_phone, status, submitted_at`,
        [input.principalId, input.businessName, input.category, input.city, input.area, input.description, input.contactEmail, input.contactPhone]
      );
      await client.query('COMMIT');
      const row = result.rows[0]!;
      return {
        id: row.id, businessName: row.business_name, category: row.category, city: row.city, area: row.area,
        description: row.description, contactEmail: row.contact_email, contactPhone: row.contact_phone,
        status: row.status, submittedAt: new Date(row.submitted_at).toISOString()
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listBusinessApplications(statusFilter: 'pending_review' | 'approved' | 'rejected' | 'all' = 'pending_review'): Promise<BusinessApplication[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const result = await client.query<{
        id: string; business_name: string; category: string; city: string; area: string;
        description: string; contact_email: string; contact_phone: string;
        status: BusinessApplication['status']; submitted_at: Date; review_notes: string | null;
      }>(
        `SELECT id, business_name, category, city, area, description, contact_email, contact_phone,
                status, submitted_at, review_notes
           FROM business_applications
          WHERE ($1::text = 'all' OR status = $1)
          ORDER BY submitted_at DESC
          LIMIT 100`,
        [statusFilter]
      );
      await client.query('COMMIT');
      return result.rows.map((row) => ({
        id: row.id, businessName: row.business_name, category: row.category, city: row.city, area: row.area,
        description: row.description, contactEmail: row.contact_email, contactPhone: row.contact_phone,
        status: row.status, submittedAt: new Date(row.submitted_at).toISOString(), reviewNotes: row.review_notes
      }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getOwnBusinessApplication(principalId: string): Promise<BusinessApplication | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.principal_id', $1, true)", [principalId]);
      const result = await client.query<{
        id: string; business_name: string; category: string; city: string; area: string;
        description: string; contact_email: string; contact_phone: string;
        status: BusinessApplication['status']; submitted_at: Date; review_notes: string | null;
      }>(
        `SELECT id, business_name, category, city, area, description, contact_email, contact_phone,
                status, submitted_at, review_notes
           FROM business_applications WHERE principal_id = $1 ORDER BY submitted_at DESC LIMIT 1`,
        [principalId]
      );
      await client.query('COMMIT');
      const row = result.rows[0];
      return row ? {
        id: row.id, businessName: row.business_name, category: row.category, city: row.city, area: row.area,
        description: row.description, contactEmail: row.contact_email, contactPhone: row.contact_phone,
        status: row.status, submittedAt: new Date(row.submitted_at).toISOString(), reviewNotes: row.review_notes
      } : undefined;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async reviewBusinessApplication(input: {
    id: string; adminId: string; decision: 'approved' | 'rejected'; xenditAccountId?: string; notes?: string;
  }): Promise<BusinessApplication | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const selected = await client.query<{
        principal_id: string; business_name: string; id: string; status: BusinessApplication['status'];
      }>(
        `SELECT principal_id, business_name, id, status
           FROM business_applications WHERE id = $1::uuid AND status = 'pending_review' FOR UPDATE`,
        [input.id]
      );
      if (!selected.rowCount) { await client.query('COMMIT'); return undefined; }
      const application = selected.rows[0]!;
      let tenantId: string | null = null;
      if (input.decision === 'approved') {
        if (!input.xenditAccountId) throw new Error('merchant_account_required');
        const tenant = await client.query<{ id: string }>(
          `INSERT INTO tenants (name, status, xendit_account_id)
           VALUES ($1, 'active', $2) RETURNING id`,
          [application.business_name, input.xenditAccountId]
        );
        tenantId = tenant.rows[0]!.id;
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
        await client.query(
          `INSERT INTO tenant_users (tenant_id, principal_id, role) VALUES ($1::uuid, $2, 'owner')`,
          [tenantId, application.principal_id]
        );
      }
      const result = await client.query<{
        id: string; business_name: string; category: string; city: string; area: string; description: string;
        contact_email: string; contact_phone: string; status: BusinessApplication['status']; submitted_at: Date; review_notes: string | null;
      }>(
        `UPDATE business_applications
            SET status = $2, tenant_id = $3::uuid, review_notes = $4, reviewed_by = $5, reviewed_at = now()
          WHERE id = $1::uuid
          RETURNING id, business_name, category, city, area, description, contact_email, contact_phone, status, submitted_at, review_notes`,
        [input.id, input.decision, tenantId, input.notes ?? null, input.adminId]
      );
      await client.query('COMMIT');
      const row = result.rows[0]!;
      return {
        id: row.id, businessName: row.business_name, category: row.category, city: row.city, area: row.area,
        description: row.description, contactEmail: row.contact_email, contactPhone: row.contact_phone,
        status: row.status, submittedAt: new Date(row.submitted_at).toISOString(), reviewNotes: row.review_notes
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createRefundRequest(bookingId: string, reason: string, customerEmail: string): Promise<RefundRequest | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.public_booking_id', $1, true)", [bookingId]);
      const booking = await client.query<{
        id: string; tenant_id: string; slot_start: Date; status: string; listing_name: string;
        split_status: string | null; customer_email: string | null;
      }>(
        `SELECT b.id, b.tenant_id, b.slot_start, b.status, l.name AS listing_name, p.split_status, b.customer_email
           FROM bookings b
           JOIN listings l ON l.id = b.listing_id AND l.tenant_id = b.tenant_id
           JOIN payment_attempts p ON p.booking_id = b.id AND p.tenant_id = b.tenant_id
          WHERE b.id = $1::uuid AND p.status = 'paid'
          FOR UPDATE OF b, p`,
        [bookingId]
      );
      if (!booking.rowCount) { await client.query('COMMIT'); return undefined; }
      const row = booking.rows[0]!;
      if (!row.customer_email || row.customer_email.trim().toLowerCase() !== customerEmail.trim().toLowerCase()) {
        throw new Error('refund_verification_failed');
      }
      if (row.status !== 'confirmed' && row.status !== 'refund_requested') throw new Error('refund_not_available');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [row.tenant_id]);
      if (row.status === 'refund_requested') {
        const existing = await client.query<{ id: string; status: string; reason: string; requested_at: Date }>(
          `SELECT id, status, reason, requested_at FROM refund_requests WHERE booking_id = $1::uuid`,
          [bookingId]
        );
        if (existing.rowCount) {
          await client.query('COMMIT');
          return {
            id: existing.rows[0]!.id, bookingId, serviceName: row.listing_name,
            status: existing.rows[0]!.status, reason: existing.rows[0]!.reason,
            requestedAt: new Date(existing.rows[0]!.requested_at).toISOString(),
            splitStatus: row.split_status ?? 'not_started'
          };
        }
      }
      const refundStatus = new Date(row.slot_start).getTime() <= Date.now()
        ? 'manual_review_required'
        : 'pending_manual_reconciliation';
      const result = await client.query<{ id: string; status: string; reason: string; requested_at: Date }>(
        `INSERT INTO refund_requests (tenant_id, booking_id, status, reason)
         VALUES ($1::uuid, $2::uuid, $3, $4)
         ON CONFLICT (booking_id) DO UPDATE SET booking_id = EXCLUDED.booking_id
         RETURNING id, status, reason, requested_at`,
        [row.tenant_id, bookingId, refundStatus, reason]
      );
      await client.query(
        `UPDATE bookings SET status = 'refund_requested'
          WHERE tenant_id = $1::uuid AND id = $2::uuid AND status = 'confirmed'`,
        [row.tenant_id, bookingId]
      );
      await client.query(
        `INSERT INTO booking_events (tenant_id, booking_id, event_type, from_status, to_status, details)
         VALUES ($1::uuid, $2::uuid, 'refund_requested', 'confirmed', 'refund_requested', jsonb_build_object('request_id', $3::text))`,
        [row.tenant_id, bookingId, result.rows[0]!.id]
      );
      await client.query('COMMIT');
      return {
        id: result.rows[0]!.id, bookingId, serviceName: row.listing_name, status: result.rows[0]!.status,
        reason: result.rows[0]!.reason, requestedAt: new Date(result.rows[0]!.requested_at).toISOString(),
        splitStatus: row.split_status ?? 'not_started'
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listRefundRequests(statusFilter: 'open' | 'resolved' | 'all' = 'open'): Promise<RefundRequest[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const whereClause = statusFilter === 'open'
        ? "r.status IN ('pending_manual_reconciliation', 'manual_review_required')"
        : statusFilter === 'resolved'
          ? "r.status IN ('refunded', 'rejected')"
          : 'true';
      const result = await client.query<{
        id: string; booking_id: string; listing_name: string; status: string; reason: string;
        requested_at: Date; split_status: string; review_notes: string | null;
      }>(
        `SELECT r.id, r.booking_id, l.name AS listing_name, r.status, r.reason, r.requested_at, p.split_status, r.review_notes
           FROM refund_requests r
           JOIN bookings b ON b.id = r.booking_id AND b.tenant_id = r.tenant_id
           JOIN listings l ON l.id = b.listing_id AND l.tenant_id = b.tenant_id
           JOIN payment_attempts p ON p.booking_id = b.id AND p.tenant_id = b.tenant_id
          WHERE ${whereClause}
          ORDER BY r.requested_at DESC
          LIMIT 100`
      );
      await client.query('COMMIT');
      return result.rows.map((row) => ({
        id: row.id, bookingId: row.booking_id, serviceName: row.listing_name, status: row.status,
        reason: row.reason, requestedAt: new Date(row.requested_at).toISOString(),
        splitStatus: row.split_status, reviewNotes: row.review_notes
      }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async resolveRefundRequest(input: { id: string; adminId: string; decision: 'refunded' | 'rejected'; notes: string }): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const selected = await client.query<{ tenant_id: string; booking_id: string; status: string }>(
        `SELECT tenant_id, booking_id, status FROM refund_requests
          WHERE id = $1::uuid AND status IN ('pending_manual_reconciliation', 'manual_review_required')
          FOR UPDATE`,
        [input.id]
      );
      if (!selected.rowCount) { await client.query('COMMIT'); return false; }
      const row = selected.rows[0]!;
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [row.tenant_id]);
      await client.query(
        `UPDATE refund_requests SET status = $2, reviewed_by = $3, reviewed_at = now(), review_notes = $4
          WHERE id = $1::uuid`,
        [input.id, input.decision, input.adminId, input.notes]
      );
      await client.query(
        `UPDATE bookings SET status = $3 WHERE id = $1::uuid AND tenant_id = $2::uuid`,
        [row.booking_id, row.tenant_id, input.decision === 'refunded' ? 'cancelled' : 'confirmed']
      );
      if (input.decision === 'refunded') {
        await client.query(
          `UPDATE payment_attempts SET status = 'refunded', updated_at = now()
            WHERE booking_id = $1::uuid AND tenant_id = $2::uuid AND status = 'paid'`,
          [row.booking_id, row.tenant_id]
        );
      }
      await client.query(
        `INSERT INTO booking_events (tenant_id, booking_id, event_type, from_status, to_status, actor_principal_id, details)
         VALUES ($1::uuid, $2::uuid, 'refund_reviewed', 'refund_requested', $3, $4,
                 jsonb_build_object('refund_request_id', $5::text, 'notes', $6::text))`,
        [row.tenant_id, row.booking_id, input.decision === 'refunded' ? 'cancelled' : 'confirmed', input.adminId, input.id, input.notes]
      );
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listPaymentReconciliations(): Promise<PaymentReconciliation[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const result = await client.query<{
        payment_attempt_id: string; booking_id: string; listing_name: string; amount_idr: string; updated_at: Date;
      }>(
        `SELECT p.id AS payment_attempt_id, p.booking_id, l.name AS listing_name, p.amount_idr, p.updated_at
           FROM payment_attempts p
           JOIN bookings b ON b.id = p.booking_id AND b.tenant_id = p.tenant_id
           JOIN listings l ON l.id = b.listing_id AND l.tenant_id = b.tenant_id
          WHERE p.provider = 'xendit' AND p.status = 'paid'
            AND p.split_status = 'failed' AND p.reconciliation_status = 'open'
          ORDER BY p.updated_at`
      );
      await client.query('COMMIT');
      return result.rows.map((row) => ({
        paymentAttemptId: row.payment_attempt_id,
        bookingId: row.booking_id,
        serviceName: row.listing_name,
        amountIdr: Number(row.amount_idr),
        updatedAt: new Date(row.updated_at).toISOString()
      }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async resolvePaymentReconciliation(input: { paymentAttemptId: string; adminId: string; notes: string }): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const selected = await client.query<{ tenant_id: string; booking_id: string; booking_status: string }>(
        `SELECT p.tenant_id, p.booking_id, b.status AS booking_status
           FROM payment_attempts p
           JOIN bookings b ON b.id = p.booking_id AND b.tenant_id = p.tenant_id
          WHERE p.id = $1::uuid AND p.reconciliation_status = 'open' AND p.split_status = 'failed'
          FOR UPDATE OF p, b`,
        [input.paymentAttemptId]
      );
      if (!selected.rowCount) { await client.query('COMMIT'); return false; }
      const row = selected.rows[0]!;
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [row.tenant_id]);
      await client.query(
        `UPDATE payment_attempts
            SET reconciliation_status = 'resolved', reconciliation_notes = $2,
                reconciled_by = $3, reconciled_at = now(), updated_at = now()
          WHERE id = $1::uuid`,
        [input.paymentAttemptId, input.notes, input.adminId]
      );
      await client.query(
        `INSERT INTO booking_events (tenant_id, booking_id, event_type, from_status, to_status, actor_principal_id, details)
         VALUES ($1::uuid, $2::uuid, 'split_reconciled', $3, $3, $4,
                 jsonb_build_object('payment_attempt_id', $5::text, 'notes', $6::text))`,
        [row.tenant_id, row.booking_id, row.booking_status, input.adminId, input.paymentAttemptId, input.notes]
      );
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getAdminOverview(): Promise<AdminOverview> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const [tenants, listings, apps, recon, refunds, outbox] = await Promise.all([
        client.query<{ active: string; suspended: string }>(
          `SELECT COUNT(*) FILTER (WHERE status = 'active') AS active,
                  COUNT(*) FILTER (WHERE status = 'suspended') AS suspended
             FROM tenants`
        ),
        client.query<{ active: string }>(`SELECT COUNT(*) AS active FROM listings WHERE status = 'active'`),
        client.query<{ pending: string }>(`SELECT COUNT(*) AS pending FROM business_applications WHERE status = 'pending_review'`),
        client.query<{ open: string }>(`SELECT COUNT(*) AS open FROM payment_attempts WHERE reconciliation_status = 'open' AND split_status = 'failed'`),
        client.query<{ open: string }>(`SELECT COUNT(*) AS open FROM refund_requests WHERE status IN ('pending_manual_reconciliation', 'manual_review_required')`),
        client.query<{ pending: string; delivered: string; stuck: string }>(
          `SELECT COUNT(*) FILTER (WHERE delivered_at IS NULL AND attempt_count < 5) AS pending,
                  COUNT(*) FILTER (WHERE delivered_at IS NOT NULL) AS delivered,
                  COUNT(*) FILTER (WHERE delivered_at IS NULL AND attempt_count >= 5) AS stuck
             FROM outbox`
        )
      ]);
      await client.query('COMMIT');
      return {
        activeTenants: Number(tenants.rows[0]?.active ?? 0),
        suspendedTenants: Number(tenants.rows[0]?.suspended ?? 0),
        activeListings: Number(listings.rows[0]?.active ?? 0),
        pendingApplications: Number(apps.rows[0]?.pending ?? 0),
        openReconciliations: Number(recon.rows[0]?.open ?? 0),
        openRefunds: Number(refunds.rows[0]?.open ?? 0),
        outboxPending: Number(outbox.rows[0]?.pending ?? 0),
        outboxDelivered: Number(outbox.rows[0]?.delivered ?? 0),
        outboxStuck: Number(outbox.rows[0]?.stuck ?? 0)
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listAdminTenants(): Promise<AdminTenant[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const result = await client.query<{
        id: string; name: string; status: TenantStatus; xendit_account_id: string | null;
        suspended_reason: string | null; listing_count: string; booking_count: string; created_at: Date;
      }>(
        `SELECT t.id, t.name, t.status, t.xendit_account_id, t.suspended_reason, t.created_at,
                (SELECT COUNT(*) FROM listings l WHERE l.tenant_id = t.id AND l.status = 'active') AS listing_count,
                (SELECT COUNT(*) FROM bookings b WHERE b.tenant_id = t.id) AS booking_count
           FROM tenants t
          ORDER BY t.created_at DESC
          LIMIT 100`
      );
      await client.query('COMMIT');
      return result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        status: row.status,
        xenditAccountId: row.xendit_account_id,
        suspendedReason: row.suspended_reason,
        listingCount: Number(row.listing_count),
        bookingCount: Number(row.booking_count),
        createdAt: new Date(row.created_at).toISOString()
      }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateAdminTenantStatus(input: { tenantId: string; adminId: string; status: TenantStatus; reason?: string }): Promise<AdminTenant | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const updated = await client.query<{
        id: string; name: string; status: TenantStatus; xendit_account_id: string | null;
        suspended_reason: string | null; created_at: Date;
      }>(
        `UPDATE tenants
            SET status = $2,
                suspended_reason = CASE WHEN $2 = 'suspended' THEN $3 ELSE NULL END,
                updated_at = now()
          WHERE id = $1::uuid
          RETURNING id, name, status, xendit_account_id, suspended_reason, created_at`,
        [input.tenantId, input.status, input.reason ?? null]
      );
      await client.query('COMMIT');
      const row = updated.rows[0];
      return row ? {
        id: row.id, name: row.name, status: row.status, xenditAccountId: row.xendit_account_id,
        suspendedReason: row.suspended_reason, listingCount: 0, bookingCount: 0,
        createdAt: new Date(row.created_at).toISOString()
      } : undefined;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listAdminOutbox(): Promise<AdminOutboxRecord[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const result = await client.query<{
        id: string; event_type: string; payload: { to?: unknown }; attempt_count: number;
        created_at: Date; published_at: Date | null; delivered_at: Date | null;
      }>(
        `SELECT id, event_type, payload, attempt_count, created_at, published_at, delivered_at
           FROM outbox
          ORDER BY created_at DESC
          LIMIT 50`
      );
      await client.query('COMMIT');
      return result.rows.map((row) => {
        const rawTo = typeof row.payload?.to === 'string' ? row.payload.to : '';
        const status: AdminOutboxRecord['status'] = row.delivered_at
          ? 'delivered'
          : row.attempt_count >= 5
            ? 'stuck'
            : row.published_at
              ? 'published'
              : 'pending';
        return {
          id: row.id,
          eventType: row.event_type,
          recipientMasked: rawTo ? maskEmail(rawTo) : '***',
          attemptCount: row.attempt_count,
          createdAt: new Date(row.created_at).toISOString(),
          publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
          deliveredAt: row.delivered_at ? new Date(row.delivered_at).toISOString() : null,
          status
        };
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async requeueOutboxItem(id: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const result = await client.query(
        `UPDATE outbox
            SET published_at = NULL, publish_lease_until = NULL, delivery_lease_until = NULL, attempt_count = 0
          WHERE id = $1::uuid AND delivered_at IS NULL`,
        [id]
      );
      await client.query('COMMIT');
      return Boolean(result.rowCount);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async expireStaleBookingsAndHolds(): Promise<{ expiredBookings: number; deletedHolds: number }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const expired = await client.query<{ id: string; tenant_id: string }>(
        `UPDATE bookings
            SET status = 'expired'
          WHERE status = 'pending_payment'
            AND checkout_expires_at IS NOT NULL
            AND checkout_expires_at <= now()
          RETURNING id, tenant_id`
      );
      for (const row of expired.rows) {
        await client.query(
          `INSERT INTO booking_events (tenant_id, booking_id, event_type, from_status, to_status, details)
           VALUES ($1::uuid, $2::uuid, 'checkout_expired', 'pending_payment', 'expired', '{}'::jsonb)`,
          [row.tenant_id, row.id]
        );
      }
      const holds = await client.query(`DELETE FROM slot_holds WHERE expires_at <= now()`);
      await client.query('COMMIT');
      return { expiredBookings: expired.rowCount ?? 0, deletedHolds: holds.rowCount ?? 0 };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async claimOutboxBatch(limit: number): Promise<OutboxEvent[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const selected = await client.query<{ id: string; event_type: string; payload: unknown }>(
        `SELECT id, event_type, payload FROM outbox
          WHERE delivered_at IS NULL AND published_at IS NULL
            AND event_type LIKE 'email.%'
            AND (publish_lease_until IS NULL OR publish_lease_until <= now())
          ORDER BY created_at
          LIMIT $1
          FOR UPDATE SKIP LOCKED`,
        [Math.max(1, Math.min(50, Math.trunc(limit)))]
      );
      for (const row of selected.rows) {
        await client.query(
          `UPDATE outbox
              SET publish_lease_until = now() + interval '2 minutes', attempt_count = attempt_count + 1
            WHERE id = $1::uuid`,
          [row.id]
        );
      }
      await client.query('COMMIT');
      return selected.rows.map((row) => ({ id: row.id, eventType: row.event_type, payload: row.payload }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async markOutboxPublished(id: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const result = await client.query(
        `UPDATE outbox
            SET published_at = COALESCE(published_at, now()), publish_lease_until = NULL
          WHERE id = $1::uuid`,
        [id]
      );
      if (!result.rowCount) throw new Error('outbox_record_not_found');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async releaseOutboxPublication(id: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      await client.query(`UPDATE outbox SET publish_lease_until = NULL WHERE id = $1::uuid AND published_at IS NULL`, [id]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async claimOutboxDelivery(id: string): Promise<'claimed' | 'busy' | 'delivered' | 'not_found'> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const result = await client.query(
        `UPDATE outbox
            SET delivery_lease_until = now() + interval '2 minutes', attempt_count = attempt_count + 1
          WHERE id = $1::uuid AND delivered_at IS NULL
            AND (delivery_lease_until IS NULL OR delivery_lease_until <= now())
          RETURNING id`,
        [id]
      );
      if (result.rowCount) { await client.query('COMMIT'); return 'claimed'; }
      const current = await client.query<{ delivered_at: Date | null }>('SELECT delivered_at FROM outbox WHERE id = $1::uuid', [id]);
      await client.query('COMMIT');
      if (!current.rowCount) return 'not_found';
      return current.rows[0]!.delivered_at ? 'delivered' : 'busy';
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async markOutboxDelivered(id: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      const result = await client.query(
        `UPDATE outbox SET delivered_at = now(), delivery_lease_until = NULL WHERE id = $1::uuid AND delivered_at IS NULL`,
        [id]
      );
      if (!result.rowCount) throw new Error('outbox_record_not_found');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async releaseOutboxDelivery(id: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_admin', 'true', true)");
      await client.query(`UPDATE outbox SET delivery_lease_until = NULL WHERE id = $1::uuid AND delivered_at IS NULL`, [id]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

let repository: PostgresRepository | undefined;

export function getRepository(): JadwalinRepository {
  if (!process.env.JADWALIN_DATABASE_URL) throw new DatabaseUnavailable();
  repository ??= new PostgresRepository();
  return repository;
}
