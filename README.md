<div align="center">

# Jadwalin.

**Local-service discovery, real-time WIB scheduling, and split-payment booking platform for Jakarta.**

[![Jadwalin CI](https://github.com/MasRizqi07/jadwalin/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/MasRizqi07/jadwalin/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19.1-183128?style=flat)
![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-183128?style=flat)
![Azure Functions v4](https://img.shields.io/badge/Azure_Functions-v4-183128?style=flat)
![PostgreSQL 16 RLS](https://img.shields.io/badge/PostgreSQL-16_RLS-183128?style=flat)
![Xendit XenPlatform](https://img.shields.io/badge/Payments-Xendit_XenPlatform-b0442b?style=flat)
![Playwright E2E](https://img.shields.io/badge/E2E-Playwright_Chromium-183128?style=flat)

[Architecture](docs/architecture.md) · [API Reference](docs/api.md) · [Setup & Deployment](docs/setup.md) · [Design System](DESIGN.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

</div>

---

## Overview

**Jadwalin** is a Bahasa Indonesia full-stack scheduling and marketplace application built for local Jakarta service providers (barbershops, wellness clinics, home repair studios, and custom categories). It enforces database-level multi-tenant isolation with PostgreSQL Row-Level Security (RLS), atomic advisory-locked 10-minute slot holds, Xendit XenPlatform hosted checkout with a flat IDR 10,000 platform commission split, and a transactional email outbox powered by Azure Communication Services.

> [!NOTE]
> **Fail-closed honesty by design:** Production paths contain zero prefilled seed customers, businesses, reviews, or bookings. When PostgreSQL or Xendit credentials are absent, endpoints return explicit HTTP `503` errors rather than falling back to local mock records.

## Capabilities by Role

| Role | Implemented Workflows |
| :--- | :--- |
| **Consumer (Guest)** | Search Jakarta services by keyword, category, area, price range, and sort order with pagination; inspect WIB availability grouped by day; lock a slot atomically for 10 minutes with a live countdown timer; pay via Xendit hosted checkout; track bookings self-service at `/pesanan` with event timelines, `.ics` calendar export, printable receipts, verified post-booking reviews, and email-verified manual refund requests. |
| **Business Owner & Staff** | Sign in via Microsoft Entra External ID (Static Web Apps OIDC); submit new business onboarding applications; manage bookings (`BookingDesk` with status/search filters, customer contacts, `completed` / `no_show` check-in, and formula-safe CSV export); publish, edit, pause, or archive listings; delete unbooked slots or generate recurring weekly WIB schedules (up to 40 slots per batch); review server-aggregated revenue & Xendit split ledgers; manage tenant `owner` / `staff` memberships. |
| **Platform Administrator** | Monitor platform health metrics (`AdminOverview`: active/suspended tenants, open splits, pending refunds, outbox queue status); review and approve/reject business applications with XenPlatform sub-account binding; suspend or reactivate tenants with mandatory reason; reconcile failed splits and manual refunds with full audit history; inspect and requeue stuck outbox emails. |

## Architecture at a Glance

```mermaid
flowchart LR
  User["Browser (React 19 + Vite)"] --> SWA["Azure Static Web Apps<br/>Entra External ID OIDC + Strict CSP"]
  SWA --> API["Azure Functions v4 (Node 20)<br/>Zod Validation + Rate Limiter"]
  API --> PG[("PostgreSQL 16<br/>Least-Privilege jadwalin_app + RLS")]
  API --> Xendit["Xendit XenPlatform<br/>Hosted Payment Sessions + Split Rule"]
  Xendit -- "Signed Webhook Callbacks" --> API
  Timer1["bookingExpiryWorker (5m)"] --> PG
  Timer2["outboxPublisher (1m)"] --> Queue["Azure Storage Queue"]
  Queue --> Worker["outboxWorker"] --> ACS["Azure Communication Services Email"]
```

For full data-flow, RLS policy, concurrency, and webhook verification details, read [docs/architecture.md](docs/architecture.md).

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.9, React Router 7, Vite 7, custom WCAG AA/AAA Light & Dark token system ([DESIGN.md](DESIGN.md)), zero heavy UI framework dependencies (`style-src 'self'` strict CSP) |
| **Backend API** | Azure Functions v4 (Node 20 ESM), TypeScript, Zod v4, `pg`, sliding-window rate limiter, `@azure/identity`, `@azure/storage-queue`, `@azure/communication-email` |
| **Database** | PostgreSQL 16, 5 ordered SQL migrations (`001` to `005`), `NOBYPASSRLS` application role (`jadwalin_app`), `pg_advisory_xact_lock` concurrency protection |
| **Infrastructure** | Azure Bicep with Azure Verified Modules (`infra/main.bicep`), Flex Consumption Functions (`FC1`), VNet-delegated PostgreSQL Flexible Server, Key Vault RBAC, Log Analytics + Application Insights |
| **Quality & CI** | ESLint 9 (`typescript-eslint`, `react-hooks`, `jsx-a11y`), Vitest + Testing Library + `jsdom`, PostgreSQL 16 RLS integration suite, Playwright headless Chromium E2E, GitHub Actions |

## Repository Structure

```text
jadwalin/
├── api/                        # Azure Functions v4 HTTP, Timer, and Queue handlers
│   └── src/
│       ├── domain/             # PostgreSQL RLS repository, Xendit, Entra identity, ACS email, rate limiter
│       ├── functions/          # HTTP API router, bookingExpiryWorker, outboxPublisher, outboxWorker
│       └── *.test.ts           # Unit, handler, email, and PostgreSQL RLS integration tests
├── database/
│   ├── migrations/             # Ordered SQL schema migrations (001 through 005)
│   └── bootstrap_app_role.sql  # Least-privilege jadwalin_app role & explicit grants
├── docs/                       # Architecture, REST API reference, and setup/deployment guide
├── e2e/                        # Playwright Chromium E2E suite (1440px, 768px, 375px, Light/Dark)
├── frontend/                   # React 19 SPA, native accessible UI primitives, design tokens
│   ├── public/                 # Static Web Apps config (CSP + route roles) and SVG favicon
│   └── src/                    # Pages, dashboard modules, hooks, calendar/CSV utils, tests
├── infra/                      # Azure Verified Modules Bicep IaC (main.bicep)
├── scripts/                    # Node migration runner (db-migrate.mjs) & dev-only seed guard
├── DESIGN.md                   # Visual identity ("Kertas & Tinta Jakarta") & verified contrast tokens
├── SECURITY.md                 # Security model, tenant isolation, and disclosure policy
├── CONTRIBUTING.md             # Contributor workflow and mandatory quality gates
└── docker-compose.yml          # Local PostgreSQL 16 + Azurite Storage Emulator
```

## Quick Start (Local Development)

### Prerequisites

- Node.js `>= 20` and npm
- Docker Desktop (for local PostgreSQL 16 + Azurite) or a local PostgreSQL 16 server
- Azure Functions Core Tools v4 (optional, to run the Functions API locally on port `7071`)

### 1. Install Dependencies

```bash
npm install
```

### 2. Start Local PostgreSQL & Apply Migrations

```bash
docker compose up -d
```

Set your local privileged migration connection and least-privilege app role password, then run the Node migration runner (applies `001` through `005` and bootstraps `jadwalin_app`):

```powershell
$env:JADWALIN_MIGRATION_DATABASE_URL = "postgresql://postgres:jadwalin_dev_admin@127.0.0.1:5432/jadwalin"
$env:JADWALIN_APP_PASSWORD = "jadwalin_dev_app_password"
npm run db:migrate
```

*(Optional, loopback development only)* Seed clearly labeled demo listings (`is_demo = true`) for local UI inspection:

```powershell
$env:NODE_ENV = "development"
npm run db:seed:dev
```

### 3. Run Frontend & API

```bash
# Terminal 1: React + Vite dev server (proxies /api to http://127.0.0.1:7071)
npm --prefix frontend run dev

# Terminal 2: Azure Functions API (copy api/local.settings.json.example to api/local.settings.json first)
npm --prefix api run start
```

## Verification & Quality Gates

Every pull request and push to `master` / `main` executes these automated gates in [.github/workflows/ci.yml](.github/workflows/ci.yml):

| Command | Scope |
| :--- | :--- |
| `npm run lint` | ESLint 9 across `frontend/`, `api/`, `e2e/`, and `scripts/` (`typescript-eslint`, `react-hooks`, `jsx-a11y`) |
| `npm run typecheck` | Strict TypeScript checking (`tsc -b` for frontend, `tsc --noEmit` for API) |
| `npm test` | Frontend component/a11y/calendar tests + API handler/domain/email tests (+ real PostgreSQL RLS integration when `JADWALIN_TEST_DATABASE_URL` is configured) |
| `npm run build` | Production Vite bundle + Static Web Apps auth config script + API TypeScript compile |
| `npm run test:e2e` | Playwright headless Chromium E2E across `1440x900`, `768x1024`, and `375x812` in Light and Dark themes |

## Operational Status & Production Prerequisites

> [!IMPORTANT]
> **Cloud deployment status:** Application code, database migrations, Bicep templates, and CI workflows are verified in this repository. Live Azure resources, Entra External ID tenants, Xendit XenPlatform sandbox/production webhooks, and verified ACS Email sender domains are **not provisioned** from this workspace and must be configured and validated in a staging sandbox before accepting real customer payments.

See [docs/setup.md](docs/setup.md) for the complete environment variable checklist, OIDC callback configuration, XenPlatform split-rule setup, and Bicep `what-if` preview instructions.
