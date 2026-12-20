# PostgreSQL schema migrations

Apply migrations once, in numeric order, using a privileged PostgreSQL migration connection to the same database configured by `JADWALIN_DATABASE_URL`:

1. `001_jadwalin.sql` creates the initial schema.
2. `002_integrity_and_atomic_holds.sql` adds tenant-consistency constraints, row-level policies, indexes, and the narrow public availability view.
3. `003_identity_xendit.sql` adds identity onboarding, payments, refunds, and reconciliation.
4. `004_email_outbox.sql` adds outbox leases and administrative dispatch policies.

Run `database/bootstrap_app_role.sql` after all migrations to grant the least-privilege application role its required access. The files contain schema changes only. Do not apply a seed, fixture, or demo-data script. The application does not depend on populated data and must show an empty state when the active catalog has no rows.

Tenant APIs require verified Static Web Apps identity and server-side tenant membership. Setting `app.tenant_id` is not authorization by itself; only server-derived identity and membership may ever set tenant-scoped context.
