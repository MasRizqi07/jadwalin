# Setup & Deployment Guide

This document covers local development setup, database migrations, Microsoft Entra External ID configuration, Xendit XenPlatform onboarding, Azure Communication Services Email, and Bicep infrastructure preview.

---

## 1. Local Development Setup

### Install Workspace Dependencies

```bash
npm install
```

### Start Local Infrastructure (PostgreSQL 16 + Azurite)

```bash
docker compose up -d
```

- PostgreSQL 16 listens on `127.0.0.1:5432` (default dev database `jadwalin`, user `postgres`, password `jadwalin_dev_admin` unless `POSTGRES_DEV_PASSWORD` is overridden).
- Azurite emulates Azure Blob, Queue, and Table storage on ports `10000` to `10002` for local Azure Functions outbox testing.

### Run Schema Migrations & Role Bootstrap

Run the built-in Node migration runner with a privileged migration URL and an application role password:

```powershell
$env:JADWALIN_MIGRATION_DATABASE_URL = "postgresql://postgres:jadwalin_dev_admin@127.0.0.1:5432/jadwalin"
$env:JADWALIN_APP_PASSWORD = "jadwalin_dev_app_password"
npm run db:migrate
```

This applies `001_jadwalin.sql` through `005_production_operations.sql` idempotently (tracked in `schema_migrations`) and configures the least-privilege `jadwalin_app` role (`NOSUPERUSER NOBYPASSRLS`).

### Configure Local API & Run Dev Servers

1. Copy `api/local.settings.json.example` to `api/local.settings.json` (git-ignored) and set `JADWALIN_DATABASE_URL` to use the `jadwalin_app` credentials:
   ```text
   postgresql://jadwalin_app:jadwalin_dev_app_password@127.0.0.1:5432/jadwalin
   ```
2. *(Optional, loopback development only)* Insert clearly flagged demo listings (`is_demo = true`):
   ```powershell
   $env:NODE_ENV = "development"
   npm run db:seed:dev
   ```
3. Run the frontend and API in separate terminals:
   ```bash
   npm --prefix frontend run dev
   npm --prefix api run start
   ```
   The Vite dev server proxies `/api` requests to local Azure Functions at `http://127.0.0.1:7071`.

---

## 2. Environment Variable Reference

### Frontend (Azure Static Web Apps)

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `JADWALIN_EXTERNAL_ID_ISSUER` | Build time | HTTPS issuer URL for Microsoft Entra External ID. Used by `frontend/scripts/configure-staticwebapp-auth.mjs` to emit custom OIDC config into `dist/staticwebapp.config.json`. |
| `JADWALIN_EXTERNAL_ID_CLIENT_ID` | SWA App Settings | Entra External ID application client ID. |
| `JADWALIN_EXTERNAL_ID_CLIENT_SECRET` | SWA App Settings | Client secret stored only in platform secure settings (never in source or build output). |

### Backend API (Azure Functions v4)

| Variable | Required For | Description |
| :--- | :--- | :--- |
| `JADWALIN_DATABASE_URL` | All API routes | Least-privilege `jadwalin_app` PostgreSQL connection string (Key Vault reference in Azure). |
| `JADWALIN_PUBLIC_ORIGIN` | Xendit Checkout | Public HTTPS origin of the Static Web App (used for Xendit return URLs). |
| `JADWALIN_XENDIT_SECRET_KEY` | Xendit Checkout | Xendit master account secret API key. |
| `JADWALIN_XENDIT_SPLIT_RULE_ID` | Xendit Checkout & Split Webhook | XenPlatform split rule ID routing a flat `IDR 10,000` to the platform account. |
| `JADWALIN_XENDIT_PLATFORM_ACCOUNT_ID` | Xendit Checkout & Split Webhook | Platform Xendit account ID receiving the flat split commission. |
| `JADWALIN_XENDIT_PAYMENT_WEBHOOK_TOKEN` | Payment Webhook | Secret callback token verified against `x-callback-token` on `/api/v1/payment/webhook`. |
| `JADWALIN_XENDIT_SPLIT_WEBHOOK_TOKEN` | Split Webhook | Separate callback token verified on `/api/v1/payment/split-webhook`. |
| `JADWALIN_XENDIT_MIN_BOOKING_IDR` | Xendit Checkout | Minimum allowed booking price (must exceed `10,000` + channel processing fees). |
| `JADWALIN_EMAIL_PROVIDER` | Email Outbox | Set to `acs` to activate Azure Communication Services delivery. |
| `JADWALIN_ACS_EMAIL_ENDPOINT` | Email Outbox | HTTPS `*.communication.azure.com` endpoint. |
| `JADWALIN_ACS_EMAIL_SENDER` | Email Outbox | Verified sender address on the configured ACS domain. |
| `JADWALIN_STORAGE_ACCOUNT_NAME` | Outbox Publisher | Azure Storage account name hosting the `jadwalin-outbox` queue (managed identity auth). |
| `JADWALIN_ALLOW_PAYMENT_SIMULATOR` | Local Dev Only | Must remain `false` in Azure. Only functions on loopback URLs in `development`/`test` without Azure host markers. |

---

## 3. Identity & Payment Provider Configuration

### Microsoft Entra External ID

1. Configure an External ID user flow supporting email OTP and email/password sign-in.
2. Register the redirect URI `https://<site-host>/.auth/login/entra-external-id/callback`.
3. Assign trusted operations staff the custom `administrator` role in **Azure Static Web Apps -> Role Management**.
4. Keep the Static Web Apps linked Functions authentication provider enabled so the Function App is not exposed to anonymous direct calls bypassing SWA identity injection.

### Xendit XenPlatform

1. Configure the master platform account and approved merchant sub-accounts. Administrators enter each merchant's XenPlatform Business ID when approving a business application.
2. Create a split rule transferring a flat **IDR 10,000** to the platform account. Merchant accounts bear Xendit channel processing fees; configure `JADWALIN_XENDIT_MIN_BOOKING_IDR` accordingly.
3. Register two separate webhook endpoints on the Static Web App host with independent callback tokens:
   - `https://<site-host>/api/v1/payment/webhook`
   - `https://<site-host>/api/v1/payment/split-webhook`
4. Validate in Xendit Sandbox before production. Payment confirmation occurs exclusively through token-verified callbacks matching reference ID, amount, and merchant Business ID. Refunds are reconciled manually in Xendit before an administrator closes the request.

---

## 4. Infrastructure & CI/CD Preview

- **CI Pipeline ([.github/workflows/ci.yml](../.github/workflows/ci.yml)):** Runs ESLint 9 (`jsx-a11y`), strict TypeScript checks, unit/API/DOM tests, production builds, a live PostgreSQL 16 RLS integration job, and Playwright Chromium E2E checks across `1440px`, `768px`, and `375px`.
- **Azure What-If Preview ([.github/workflows/deploy-oidc.yml](../.github/workflows/deploy-oidc.yml)):** Validates code and compiles `infra/main.bicep`. Optional manual `workflow_dispatch` runs `az deployment group what-if` via GitHub OIDC without provisioning or mutating resources automatically.

Before configuring the optional `what-if` environment (`dev`, `staging`, or `production`), set these GitHub Environment values and require human reviewers for production:

- **Variables:** `AZURE_RESOURCE_GROUP`, `AZURE_LOCATION`, `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `POSTGRES_SKU_NAME`
- **Secrets:** `POSTGRES_ADMIN_PASSWORD`, `JADWALIN_DATABASE_URL`
