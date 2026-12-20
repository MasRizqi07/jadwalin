# PostgreSQL Schema Migrations

Apply migrations in strict numeric order using a privileged PostgreSQL migration connection (`JADWALIN_MIGRATION_DATABASE_URL`) before running the API with the least-privilege `jadwalin_app` role.

## Migration Order

| File | Purpose |
| :--- | :--- |
| [001_jadwalin.sql](001_jadwalin.sql) | Core tables (`tenants`, `tenant_users`, `categories`, `listings`, `schedules`, `slot_holds`, `bookings`, `payment_attempts`, `outbox`) and initial RLS policies. |
| [002_integrity_and_atomic_holds.sql](002_integrity_and_atomic_holds.sql) | Composite tenant foreign keys, `booking_events` audit ledger, expired-hold safe lookup indexes, comprehensive RLS across all tenant tables, and the security-barrier `public_available_slots` view. |
| [003_identity_xendit.sql](003_identity_xendit.sql) | `business_applications`, `payment_split_events`, `refund_requests`, XenPlatform sub-account & split columns, price snapshots on `slot_holds` / `bookings`, and admin/webhook RLS policies. |
| [004_email_outbox.sql](004_email_outbox.sql) | Transactional outbox lease columns (`published_at`, `publish_lease_until`, `delivery_lease_until`, `attempt_count`) and dispatch indexes. |
| [005_production_operations.sql](005_production_operations.sql) | Listing lifecycle (`active`, `paused`, `archived`), tenant governance (`active`, `suspended`), `booking_code`, `checkout_expires_at`, `completed`/`no_show` states, RLS-protected `reviews` table, and updated `public_available_slots` expiry filter. |

## Applying Migrations

### Option 1: Built-in Node Migration Runner (Recommended)

Tracks applied files idempotently in `schema_migrations` and bootstraps `jadwalin_app` when `JADWALIN_APP_PASSWORD` is provided:

```powershell
$env:JADWALIN_MIGRATION_DATABASE_URL = "postgresql://<admin>:<password>@<host>:5432/jadwalin"
$env:JADWALIN_APP_PASSWORD = "<strong-app-role-password>"
npm run db:migrate
```

### Option 2: Manual `psql`

```bash
psql "$JADWALIN_MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/001_jadwalin.sql
psql "$JADWALIN_MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/002_integrity_and_atomic_holds.sql
psql "$JADWALIN_MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/003_identity_xendit.sql
psql "$JADWALIN_MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/004_email_outbox.sql
psql "$JADWALIN_MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/005_production_operations.sql
psql "$JADWALIN_MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f database/bootstrap_app_role.sql
```

## Security Invariants

- `jadwalin_app` is created with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`. It is never a table owner and cannot bypass Row-Level Security.
- Setting `app.tenant_id` in PostgreSQL is a defense-in-depth layer, never a substitute for server-side Static Web Apps identity and `tenant_users` membership verification.
- Production migrations never insert seed records. For explicit loopback local development only, see `scripts/seed-dev-only.mjs`.
