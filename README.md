# Jadwalin

Jadwalin is a Bahasa Indonesia Jakarta pilot for local-service discovery and appointment scheduling.

## Repository boundary

All Jadwalin application code and tooling are inside `jadwalin/`. The repository-root portfolio and its dependencies/configuration are kept separate.

## Local setup

Install the workspace dependencies from this directory with `npm install`. For local PostgreSQL + Azurite storage emulation, start `docker compose up -d`. Apply all schema migrations (`001_jadwalin.sql` through `005_production_operations.sql`) and bootstrap the least-privilege `jadwalin_app` role either with the built-in Node runner (`npm run db:migrate` with `JADWALIN_MIGRATION_DATABASE_URL` and `JADWALIN_APP_PASSWORD`) or manually via `psql`:

```text
psql "<JADWALIN_MIGRATION_DATABASE_URL>" -v ON_ERROR_STOP=1 -f database/migrations/001_jadwalin.sql
psql "<JADWALIN_MIGRATION_DATABASE_URL>" -v ON_ERROR_STOP=1 -f database/migrations/002_integrity_and_atomic_holds.sql
psql "<JADWALIN_MIGRATION_DATABASE_URL>" -v ON_ERROR_STOP=1 -f database/migrations/003_identity_xendit.sql
psql "<JADWALIN_MIGRATION_DATABASE_URL>" -v ON_ERROR_STOP=1 -f database/migrations/004_email_outbox.sql
psql "<JADWALIN_MIGRATION_DATABASE_URL>" -v ON_ERROR_STOP=1 -f database/migrations/005_production_operations.sql
psql "<JADWALIN_MIGRATION_DATABASE_URL>" -v ON_ERROR_STOP=1 -f database/bootstrap_app_role.sql
```

Configure `JADWALIN_DATABASE_URL` with the resulting `jadwalin_app` credentials for the API. Production deploys contain zero seeded records and fail closed (`503`) if PostgreSQL is unavailable. For explicit loopback-only local development UI testing, `NODE_ENV=development npm run db:seed:dev` creates clearly flagged (`is_demo = true`) sample listings.

Run the frontend with `npm --prefix frontend run dev`. Run API locally with Azure Functions Core Tools (`npm --prefix api run start`) and the local settings example as a starting point. The frontend proxies `/api` to Functions at `127.0.0.1:7071`.

## Verification commands

- `npm run lint` (ESLint 9 + TypeScript + React Hooks + `jsx-a11y`)
- `npm run typecheck`
- `npm test` (Frontend jsdom/Testing Library + API Vitest suite; also runs real Postgres RLS integration when `JADWALIN_TEST_DATABASE_URL` is set)
- `npm run build`
- `npm run test:e2e` (Playwright headless Chromium across 1440px, 768px, and 375px in Light & Dark modes)

API tests cover health, discovery, availability, holds, hosted checkout creation, webhook authentication, tenant membership checks, business applications, and administrator role enforcement without requiring Azure Functions Core Tools or PostgreSQL. They use injected repository doubles only for isolated tests; production handlers never fall back to those doubles.

## Identity and owner onboarding

- Set `JADWALIN_EXTERNAL_ID_ISSUER` during the frontend build to generate the custom OIDC provider config. Configure the Static Web Apps secure application settings `JADWALIN_EXTERNAL_ID_CLIENT_ID` and `JADWALIN_EXTERNAL_ID_CLIENT_SECRET`; do not put the client secret in source or the build artifact.
- In the Entra External ID app registration, allow `https://<site-host>/.auth/login/entra-external-id/callback` and configure the selected email OTP/email-password user flow.
- Assign the custom `administrator` role manually in Static Web Apps Role Management. Admin API handlers independently require this role.
- Owners can submit business applications; approval associates the verified principal with a tenant and requires an administrator-entered XenPlatform sub-account Business ID. Tenant data is scoped by membership and PostgreSQL RLS.
- Approved tenant members can publish active service listings and add future availability slots from the business dashboard. Slot creation is tenant-scoped, uses WIB in the UI, enforces service duration, and rejects overlapping schedules.
- Keep the linked Functions authentication provider enabled. Microsoft documents that the linked backend is exclusive to its Static Web App when backend authentication is not removed; do not enable anonymous direct Function App access.

## Xendit payments and refunds

- Checkout uses Xendit hosted Payment Sessions on behalf of the tenant's approved XenPlatform sub-account. Hosted checkout displays payment methods activated for that account.
- Configure these Function App settings through Key Vault references or the platform's secure settings: `JADWALIN_XENDIT_SECRET_KEY`, `JADWALIN_XENDIT_SPLIT_RULE_ID`, `JADWALIN_XENDIT_PLATFORM_ACCOUNT_ID`, `JADWALIN_XENDIT_PAYMENT_WEBHOOK_TOKEN`, `JADWALIN_XENDIT_SPLIT_WEBHOOK_TOKEN`, `JADWALIN_XENDIT_MIN_BOOKING_IDR`, and `JADWALIN_PUBLIC_ORIGIN`.
- The split rule must transfer a flat IDR 10,000 to the platform account. Merchant accounts bear provider processing fees. Set the minimum booking amount using the actual Xendit channel fee schedule so the merchant balance can cover both the split and those fees. Checkout fails closed unless all provider settings are present.
- Configure Xendit callbacks to `https://<site-host>/api/v1/payment/webhook` and `https://<site-host>/api/v1/payment/split-webhook`, with separate callback tokens. Payment status is accepted only from a token-verified callback matching the stored payment reference, amount, and merchant Business ID.
- A payment can confirm a booking while its split remains pending. Split failures appear in the administrator reconciliation panel; an administrator must reconcile them in Xendit before closing the case.
- Refund handling is intentionally manual: a consumer can submit a request, and an administrator records completion only after performing the full refund and split reconciliation in Xendit. After service start, the request is explicitly marked for manual review. The API does not issue a provider refund automatically.

## Current capability and blockers

- Public catalog, availability, and holds use PostgreSQL when configured. Apply all migrations before serving them.
- Holds use transactions and an advisory lock to prevent duplicate active holds; the service price is snapshotted for checkout.
- Hosted checkout, identity, and admin workflows are implemented but are unavailable until their database, OIDC, XenPlatform, callback, and secure app settings are configured and validated in a sandbox.
- The visibly labeled development simulator can only report `pending`, never a paid/confirmed state. The API requires `NODE_ENV=development` or `test`, explicit `JADWALIN_ALLOW_PAYMENT_SIMULATOR=true`, a loopback request URL, and no known Azure-hosted identity/site markers. Do not configure it as a production capability.
- Verified payment confirmations are written to a transactional outbox. A timer publisher and queue consumer deliver them through Azure Communication Services Email using Entra credentials; processing is at-least-once, and delivery stays inactive until ACS endpoint/sender and managed-identity permissions are configured.
- The GitHub Actions workflow runs type checks, tests, builds, and Bicep compilation. Its optional OIDC job runs an Azure what-if preview only; it does not provision infrastructure or deploy application code.
- Azure resources are not provisioned and the project is not deployed. There is no live Xendit or Entra tenant configured, and no database migration or end-to-end payment callback has been run here. Do not claim production readiness until those checks, account onboarding, privacy/terms review, monitoring, and release approvals are complete.

The linked Azure Functions backend requires the Static Web Apps Standard plan. Before running the optional what-if job, configure the selected GitHub Environment with `AZURE_RESOURCE_GROUP`, `AZURE_LOCATION`, `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, and `POSTGRES_SKU_NAME` variables, plus `POSTGRES_ADMIN_PASSWORD` and the least-privilege `JADWALIN_DATABASE_URL` secrets. Restrict the federated identity credential to this repository and environment, and add required reviewers to the production environment before any future release workflow is enabled.

See `.azure/project-plan.md` in the repository root and `.azure/integration-plan.md` here for product and implementation boundaries.
