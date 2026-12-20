# Jadwalin System Architecture

This document explains how Jadwalin enforces multi-tenant isolation, prevents double bookings under concurrency, verifies Xendit payments and splits, recovers abandoned checkouts, and delivers email notifications reliably.

---

## 1. End-to-End Booking & Payment Sequence

```mermaid
sequenceDiagram
  actor Guest as Consumer (Browser)
  participant Web as React SPA (SWA)
  participant API as Azure Functions API
  participant DB as PostgreSQL 16 (RLS)
  participant Xendit as Xendit XenPlatform

  Guest->>Web: Pick WIB slot & click "Tahan waktu 10 menit"
  Web->>API: POST /api/v1/bookings/hold
  API->>DB: BEGIN + pg_advisory_xact_lock(listing:slot)
  DB->>DB: Expire stale holds & pending_payment > 30m
  DB->>DB: Check active holds/bookings -> INSERT slot_holds (10m TTL, price snapshot)
  DB-->>API: holdId, expiresAt, tenantId
  API-->>Web: 201 Created (persisted in sessionStorage + live countdown)

  Guest->>Web: Fill contact + accept Terms/Privacy & submit
  Web->>API: POST /api/v1/checkout
  API->>DB: Verify hold active -> INSERT bookings (JDL-code, 30m expiry) + payment_attempts
  API->>Xendit: POST /sessions (for-user-id: merchant, with-split-rule: IDR 10,000)
  Xendit-->>API: payment_session_id, payment_link_url (domain-validated)
  API->>DB: Save session ID & checkout URL
  API-->>Web: 201 Created -> Redirect browser to Xendit

  Xendit->>API: POST /api/v1/payment/webhook (x-callback-token)
  API->>API: timingSafeEqual(token) + Zod schema validation
  API->>DB: Verify business_id + amount_idr -> booking=confirmed + INSERT outbox
  API-->>Xendit: 200 OK

  Xendit->>API: POST /api/v1/payment/split-webhook (separate token)
  API->>DB: Record payment_split_events (idempotent ON CONFLICT) -> update split_status
```

---

## 2. Multi-Tenant Isolation Model

Jadwalin enforces **two independent authorization layers** on every tenant operation:

1. **Application Layer (`api/src/functions/api.ts` & `api/src/domain/identity.ts`):**
   - Reads the Static Web Apps injected `x-ms-client-principal` base64 header.
   - Verifies the `authenticated` role (or `administrator` for admin endpoints).
   - Queries `tenant_users` to verify that `principal_id` belongs to the requested `tenantId` and holds the required role (`owner` vs `staff`).
2. **Database Layer (PostgreSQL Row-Level Security):**
   - The API connects exclusively as `jadwalin_app`, created with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`.
   - Every transaction calls `set_config(..., true)` (transaction-local only, safe under `pg` connection pooling):
     - `app.principal_id` for membership & own business-application lookups.
     - `app.tenant_id` after membership verification for `listings`, `schedules`, `slot_holds`, `bookings`, `payment_attempts`, `booking_events`, `payment_split_events`, `refund_requests`, and `reviews`.
     - `app.public_booking_id` / `app.public_booking_code` for narrowly scoped public checkout status, lookup, and email-verified refund/review checks.
     - `app.provider_reference_id` for Xendit webhook lookups.
     - `app.is_admin` strictly inside administrator handlers and background timer/queue workers.

---

## 3. Concurrency, Slot Integrity & Abandoned Checkout Recovery

- **Double-booking prevention:** `createHold()` acquires `pg_advisory_xact_lock(hashtextextended(listing_id || ':' || starts_at, 0))` before checking `slot_holds` and `bookings`. A partial unique index `one_confirmed_slot` provides a database-level safety net.
- **Price integrity:** `slot_holds.price_idr` snapshots the listing price at hold creation so mid-checkout price edits cannot surprise the customer or break amount matching.
- **Abandoned checkout recovery (`bookingExpiryWorker`):**
  - Every `pending_payment` booking receives `checkout_expires_at = now() + interval '30 minutes'`.
  - Both `bookingExpiryWorker` (runs every 5 minutes) and `createHold()` transition expired `pending_payment` bookings to `expired`, log `checkout_expired` in `booking_events`, and clean expired `slot_holds`, returning abandoned slots to `public_available_slots`.

---

## 4. Transactional Email Outbox

```mermaid
flowchart LR
  Webhook["paymentWebhook (verified)"] -- "Same DB Transaction" --> Outbox[("outbox table")]
  Pub["outboxPublisher (1m timer)<br/>FOR UPDATE SKIP LOCKED + 2m lease"] --> Queue["Azure Storage Queue<br/>jadwalin-outbox"]
  Queue --> Worker["outboxWorker<br/>claimOutboxDelivery + 2m lease"]
  Worker --> ACS["Azure Communication Services Email<br/>DefaultAzureCredential"]
  Worker --> Mark["markOutboxDelivered"]
```

- Because booking confirmation and `INSERT INTO outbox` occur inside the same PostgreSQL transaction, confirmed payments never lose their email event on crash.
- Delivery is **at-least-once** with 2-minute leases (`publish_lease_until`, `delivery_lease_until`) and attempt tracking (`attempt_count`).
- Administrators can inspect masked outbox status (`pending`, `published`, `delivered`, `stuck`) and requeue stuck items from the Admin Console (`Antrean Email`).

---

## 5. Role Matrix

| Capability | Guest | Staff | Owner | Administrator |
| :--- | :---: | :---: | :---: | :---: |
| Discover listings, filter, sort, view reviews | Yes | Yes | Yes | Yes |
| Hold slot, checkout via Xendit, lookup `/pesanan`, `.ics` export | Yes | Yes | Yes | Yes |
| Submit verified review or refund request (email-verified) | Yes | Yes | Yes | Yes |
| View tenant bookings (with customer contact), export CSV, check-in (`completed`/`no_show`) | No | Yes | Yes | No |
| Add/delete unbooked slots & run weekly schedule generator | No | Yes | Yes | No |
| Create, edit, pause, archive listings & manage team `staff`/`owner` | No | No | Yes | No |
| View tenant revenue & split ledger | No | Yes | Yes | No |
| Approve/reject business applications, suspend/reactivate tenants, reconcile splits/refunds, requeue outbox | No | No | No | Yes |
