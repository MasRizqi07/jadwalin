# PostgreSQL schema migrations

Apply migrations once, in numeric order, using a privileged PostgreSQL migration connection to the same database configured by `JADWALIN_DATABASE_URL`:

1. `001_jadwalin.sql` creates the initial schema.
2. `002_integrity_and_atomic_holds.sql` adds tenant-consistency constraints, row-level policies, indexes, and the narrow public availability view.
3. `003_identity_xendit.sql` adds identity onboarding, payments, refunds, and reconciliation.
4. `004_email_outbox.sql` adds outbox leases and administrative dispatch policies.
5. `005_production_operations.sql` adds human-readable booking codes, checkout expiry timestamps, completion/no-show states, listing/tenant lifecycle constraints, and RLS-protected verified reviews.

Run `npm run db:migrate` (or `database/bootstrap_app_role.sql` via `psql`) after all migrations to grant the least-privilege application role its required access. Production deployments contain zero seeded records; the application shows honest empty states when the active catalog has no rows.

Tenant APIs require verified Static Web Apps identity and server-side tenant membership. Setting `app.tenant_id` is not authorization by itself; only server-derived identity and membership may ever set tenant-scoped context.
