# REST API Reference

All HTTP endpoints are served under `/api/v1` via Azure Functions v4 linked behind Azure Static Web Apps. Every response includes `cache-control: no-store` and `x-content-type-options: nosniff`.

---

## 1. Public & Consumer Endpoints

| Method | Path | Rate Limit | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | None | Runs `SELECT 1` against PostgreSQL. Returns `200 { status: "ok", database: "connected" }` or `503`. |
| `GET` | `/api/v1/discovery` | None | Paginated active catalog. Query params: `city` (default `Jakarta`), `category`, `area`, `q`, `id`, `minPrice`, `maxPrice`, `sort` (`name`, `price_asc`, `price_desc`, `newest`, `rating`), `page` (`1..200`), `limit` (`1..50`). Returns `{ city, items, total, page, totalPages, categories, areas, demo }`. |
| `GET` | `/api/v1/listings/{listingId}/availability` | None | Available future WIB slots (`from` / `to` ISO window, max 31 days). |
| `GET` | `/api/v1/listings/{listingId}/reviews` | None | Up to 50 latest verified customer reviews for a listing. |
| `POST` | `/api/v1/bookings/hold` | 12 req / min | Atomically locks a slot for 10 minutes. Body: `{ listingId, slotId }`. Returns `201 { holdId, expiresAt, tenantId, status: "held" }` or `409 slot_unavailable`. |
| `POST` | `/api/v1/checkout` | 10 req / min | Creates booking (`JDL-...` code, 30-min payment TTL) and Xendit hosted checkout session. Body: `{ holdId, tenantId, customerName, customerEmail, customerPhone }`. Returns `201 { bookingId, bookingCode, checkoutUrl, status: "pending_payment" }` or `503` if Xendit is unconfigured. |
| `GET` | `/api/v1/checkout/status?bookingId={uuid}` | None | Returns `{ bookingStatus, paymentStatus, splitStatus, bookingCode }`. |
| `POST` | `/api/v1/bookings/lookup` | 20 req / min | Self-service receipt lookup. Body: `{ bookingCodeOrId, customerEmail }`. Returns `200 { receipt }` with booking timeline, or `403 booking_verification_failed`. |
| `POST` | `/api/v1/reviews` | 5 req / min | Creates a verified post-booking review. Body: `{ bookingId, customerEmail, rating (1..5), comment }`. Requires `confirmed` or `completed` booking; returns `403` on email mismatch, `409` if already reviewed. |
| `POST` | `/api/v1/refunds` | 5 req / min | Submits a manual refund request. Body: `{ bookingId, customerEmail, reason }`. Returns `201 { refund }`, `403` on email mismatch, or `409` if ineligible. |
| `POST` | `/api/v1/payment/simulate` | Dev loopback only | Returns `200 { status: "pending", realPayment: false }` only when `NODE_ENV` is `development`/`test`, `JADWALIN_ALLOW_PAYMENT_SIMULATOR=true`, loopback URL, and no Azure host markers. Always returns `403` otherwise. |

---

## 2. Xendit Webhook Endpoints

| Method | Path | Authentication | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/payment/webhook` | `x-callback-token` (`JADWALIN_XENDIT_PAYMENT_WEBHOOK_TOKEN`) | Handles `payment.capture`, `payment.failure`, and `payment.authorization`. Verifies stored `business_id`, `amount_idr`, and `payment_id`; transitions booking to `confirmed` (enqueuing outbox email) or `expired`. |
| `POST` | `/api/v1/payment/split-webhook` | `x-callback-token` (`JADWALIN_XENDIT_SPLIT_WEBHOOK_TOKEN`) | Handles `split.payment` (`COMPLETED` / `FAILED`). Verifies configured `split_rule_id`, `destination_account_id`, and merchant `source_account_id`. Opens reconciliation case on `FAILED`. |

---

## 3. Authenticated Tenant Endpoints (Owner & Staff)

All routes below require a valid Static Web Apps `authenticated` principal (`401` otherwise) and verified `tenant_users` membership (`403` otherwise).

| Method | Path | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/tenant/memberships` | Authenticated | Lists active tenants the signed-in user belongs to. |
| `GET` | `/api/v1/business-applications/me` | Authenticated | Returns the signed-in user's latest business application status. |
| `POST` | `/api/v1/business-applications` | Authenticated | Submits a new business onboarding application (contact email must match verified login email). |
| `GET` | `/api/v1/tenant/{tenantId}/bookings` | Staff / Owner | Lists tenant bookings with customer contact and payment/split status. Supports `?status=&q=&from=&to=`. |
| `PATCH` | `/api/v1/tenant/{tenantId}/bookings/{bookingId}/status` | Staff / Owner | Transitions a `confirmed` booking to `completed` or `no_show`. |
| `GET` | `/api/v1/tenant/{tenantId}/ledger` | Staff / Owner | Returns real aggregated paid revenue, flat IDR 10,000 commission total, net estimate before Xendit channel fees, and split/refund counts. |
| `GET` | `/api/v1/tenant/{tenantId}/listings` | Staff / Owner | Lists all tenant listings (`active`, `paused`, `archived`) with real rating aggregates. |
| `POST` | `/api/v1/tenant/{tenantId}/listings` | Owner | Publishes a new service listing. |
| `PATCH` | `/api/v1/tenant/{tenantId}/listings/{listingId}` | Owner | Updates listing fields or lifecycle status (`active`, `paused`, `archived`). |
| `POST` | `/api/v1/tenant/{tenantId}/listings/{listingId}/availability` | Staff / Owner | Adds 1 to 40 future WIB slots (within 60 days), rejecting overlapping intervals (`409`). |
| `DELETE` | `/api/v1/tenant/{tenantId}/listings/{listingId}/availability/{slotId}` | Staff / Owner | Deletes an unbooked future slot (`409 slot_already_booked` if held or booked). |
| `GET` | `/api/v1/tenant/{tenantId}/staff` | Owner | Lists tenant `owner` and `staff` members. |
| `POST` | `/api/v1/tenant/{tenantId}/staff` | Owner | Adds or updates a member `{ memberPrincipalId, role }`. |
| `DELETE` | `/api/v1/tenant/{tenantId}/staff?principalId={id}` | Owner | Removes a member (`409 last_owner_required` if removing the final owner). |

---

## 4. Platform Administrator Endpoints

All routes below require the Static Web Apps custom `administrator` role (`403` otherwise) and validate UUID route parameters (`400` on invalid UUID).

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/admin/overview` | Platform operational summary counts (tenants, active listings, pending applications, open splits/refunds, outbox queue health). |
| `GET` | `/api/v1/admin/tenants` | Lists all tenants with XenPlatform account ID, listing count, and booking count. |
| `PATCH` | `/api/v1/admin/tenants/{tenantId}` | Suspends (requires `reason` >= 5 chars) or reactivates a tenant. |
| `GET` | `/api/v1/admin/business-applications?status=pending_review\|approved\|rejected\|all` | Lists pending or historical onboarding applications. |
| `POST` | `/api/v1/admin/business-applications/{applicationId}` | Approves (binding `xenditAccountId` and creating active tenant + owner membership) or rejects an application. |
| `GET` | `/api/v1/admin/reconciliations` | Lists open failed-split cases requiring manual Xendit reconciliation. |
| `POST` | `/api/v1/admin/reconciliations/{paymentAttemptId}` | Marks a split failure reconciled after manual Xendit confirmation notes. |
| `GET` | `/api/v1/admin/refunds?status=open\|resolved\|all` | Lists open or historical manual refund requests. |
| `POST` | `/api/v1/admin/refunds/{refundId}` | Marks a refund `refunded` (requiring Xendit confirmation notes) or `rejected`. |
| `GET` | `/api/v1/admin/outbox` | Lists the 50 most recent email outbox records with masked recipient addresses. |
| `POST` | `/api/v1/admin/outbox/{outboxId}/requeue` | Resets lease/attempt flags on an undelivered outbox email for retry. |

---

## 5. Standard Error Contract

Error responses use a consistent JSON envelope:

```json
{
  "error": "rate_limited",
  "message": "Terlalu banyak permintaan. Coba kembali beberapa saat lagi."
}
```

- `400`: Invalid payload, UUID parameter, or query filter (`invalid_request`).
- `401`: Missing/malformed principal or invalid webhook callback token.
- `403`: Missing role/membership, email verification mismatch, or disabled simulator.
- `404`: Resource not found.
- `409`: Slot unavailable/booked, hold expired, duplicate review, webhook mismatch, or last-owner protection.
- `429`: Sliding-window rate limit exceeded (includes `Retry-After` header in seconds).
- `502`: Upstream Xendit checkout session creation failure.
- `503`: PostgreSQL or Xendit provider configuration unavailable (fail-closed).
