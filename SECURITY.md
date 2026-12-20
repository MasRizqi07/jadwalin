# Security Policy

## Security Architecture & Guarantees

Jadwalin is engineered with defense-in-depth across identity, database access, payments, and browser security:

- **Least-Privilege Database Access & RLS:** The runtime API connects using the `jadwalin_app` role (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`). Tenant tables enforce Row-Level Security bound to transaction-local `set_config(..., true)` contexts after server-side membership validation.
- **Server-Authoritative Payments & Webhooks:** Service prices are snapshotted server-side into `slot_holds` and `bookings`. Browser return redirects never confirm payment; bookings confirm exclusively via constant-time (`timingSafeEqual`) token-verified Xendit callbacks matching stored reference ID, amount, and merchant Business ID. Checkout URLs returned by Xendit are validated against allowed `https:` Xendit domains.
- **Guest Self-Service Verification:** Booking lookup (`/api/v1/bookings/lookup`), verified review submission (`/api/v1/reviews`), and manual refund requests (`/api/v1/refunds`) require server-side email verification against the booking record and are protected by sliding-window rate limits (`429 Retry-After`).
- **Strict Browser Security Headers:** Azure Static Web Apps ships `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and a strict Content Security Policy (`style-src 'self' https://fonts.googleapis.com`, zero `'unsafe-inline'`, zero inline React `style={{}}`).
- **CSV Export Hardening:** Tenant booking CSV exports escape cells starting with `=`, `+`, `-`, or `@` to neutralize spreadsheet formula injection.
- **Zero Secrets in Source:** All database URLs, OIDC secrets, and Xendit keys live strictly in Azure Key Vault or platform secure settings. Storage and ACS Email use Azure Managed Identity (`DefaultAzureCredential`).

## Reporting a Vulnerability

If you discover a security vulnerability in Jadwalin:

1. **Do not** open a public GitHub issue containing exploit details, credentials, or reproduction payloads.
2. Use GitHub **Private Vulnerability Reporting** (Security tab -> *Report a vulnerability*) on [MasRizqi07/jadwalin](https://github.com/MasRizqi07/jadwalin/security), or contact the repository maintainer privately through GitHub.
3. Include affected file paths or endpoints, clear reproduction steps, and potential impact.

Reports are reviewed promptly, and verified fixes are prioritized before public disclosure.
