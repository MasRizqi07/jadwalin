# Contributing to Jadwalin

Thank you for your interest in improving Jadwalin. This guide explains the local workflow, engineering standards, and mandatory checks expected on every pull request.

---

## 1. Local Workflow

1. Fork or branch off `master` (`git checkout -b feat/your-change` or `fix/your-change`).
2. Install dependencies from the repository root:
   ```bash
   npm install
   ```
3. *(Optional, for database changes)* Start local PostgreSQL 16 + Azurite and run migrations:
   ```bash
   docker compose up -d
   ```
   ```powershell
   $env:JADWALIN_MIGRATION_DATABASE_URL = "postgresql://postgres:jadwalin_dev_admin@127.0.0.1:5432/jadwalin"
   $env:JADWALIN_APP_PASSWORD = "jadwalin_dev_app_password"
   npm run db:migrate
   ```

---

## 2. Engineering & Design Standards

- **Strict TypeScript:** Avoid `any`; validate all external inputs with `zod` on the backend and use explicit discriminated states (`loading`, `empty`, `error`, `success`) on the frontend.
- **Database Safety:** Any new table or column must ship in a numbered SQL migration under `database/migrations/`, include appropriate RLS policies, and update `database/bootstrap_app_role.sql` + `scripts/db-migrate.mjs` explicit grants. Never add production seed records.
- **Design System & Accessibility:** Follow [DESIGN.md](DESIGN.md) ("Kertas & Tinta Jakarta"):
  - Reuse CSS custom properties from `frontend/src/styles/tokens.css` (zero inline `style={{}}` to preserve strict CSP).
  - Verify both Light and Dark mode contrast (`>= 4.5:1` text, `>= 3.0:1` UI borders).
  - Maintain `>= 44x44px` tap targets, semantic HTML (`<button>`, `<a href>`, `<label htmlFor>`), keyboard navigation (`Tab`, `Enter`, `Escape`), and `@media (prefers-reduced-motion: reduce)`.
  - Avoid em dashes (`U+2014`), fabricated statistics/testimonials, and generic marketing buzzwords in UI copy.

---

## 3. Mandatory Checks Before Opening a Pull Request

Run all five commands from the repository root and confirm every check exits with `0`:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

If your changes touch PostgreSQL queries, RLS policies, or migrations, also run the real PostgreSQL integration test suite against local Docker Postgres:

```powershell
$env:JADWALIN_TEST_DATABASE_URL = "postgresql://jadwalin_app:jadwalin_dev_app_password@127.0.0.1:5432/jadwalin"
npm --prefix api run test
```

Keep pull requests focused on one coherent change and describe both the behavior change and the verification commands you ran.
