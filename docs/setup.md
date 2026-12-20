# Setup and deployment prerequisites

## Local application

Use the Jadwalin workspace dependencies and run `npm --prefix frontend run dev`. The Vite proxy forwards `/api` requests to local Azure Functions on port `7071`. For local PostgreSQL + Azurite emulation, run `docker compose up -d`, set `JADWALIN_MIGRATION_DATABASE_URL` and `JADWALIN_APP_PASSWORD`, then run `npm run db:migrate` to apply migrations `001_jadwalin.sql` through `005_production_operations.sql` and bootstrap the least-privilege `jadwalin_app` role.

The app has no seeded customers, providers, reviews, or bookings. PostgreSQL failures surface as explicit API errors rather than mock records.

After an administrator approves a business and configures its XenPlatform account, an authenticated tenant member can publish a service and add future availability slots in the business dashboard. Slot times are entered as WIB; the API rejects overlapping or out-of-window schedules.

## Entra External ID

Set `JADWALIN_EXTERNAL_ID_ISSUER` during the frontend build to generate the Static Web Apps custom OIDC provider config. Configure the Static Web Apps secure application settings `JADWALIN_EXTERNAL_ID_CLIENT_ID` and `JADWALIN_EXTERNAL_ID_CLIENT_SECRET`; never place the client secret in source or the browser bundle.

Configure an External ID user flow for email OTP and email/password, and register `https://<site-host>/.auth/login/entra-external-id/callback`. Assign trusted staff the custom `administrator` role through Static Web Apps Role Management. Keep the Azure Static Web Apps linked-backend identity provider enabled; do not make the Function App directly accessible to unauthenticated callers.

## XenPlatform

Checkout stays disabled until all required Function App settings are present:

- `JADWALIN_XENDIT_SECRET_KEY`
- `JADWALIN_XENDIT_SPLIT_RULE_ID`
- `JADWALIN_XENDIT_PLATFORM_ACCOUNT_ID`
- `JADWALIN_XENDIT_PAYMENT_WEBHOOK_TOKEN`
- `JADWALIN_XENDIT_SPLIT_WEBHOOK_TOKEN`
- `JADWALIN_XENDIT_MIN_BOOKING_IDR`
- `JADWALIN_PUBLIC_ORIGIN`

Store secrets in Key Vault or secure platform settings. Create an XenPlatform split rule routing a flat IDR 10,000 to the platform account. Merchant accounts bear provider processing fees; set the minimum booking amount from the actual account/channel fee schedule so the split leaves sufficient funds for those fees.

Configure separate callbacks on the Static Web Apps host:

- `https://<site-host>/api/v1/payment/webhook`
- `https://<site-host>/api/v1/payment/split-webhook`

Use Xendit sandbox first. Payment success is accepted only from a token-verified callback matching the stored payment reference, amount, and merchant Business ID. Split status is tracked separately. Split failures and refunds require manual reconciliation in Xendit before an administrator marks them resolved.

## Deployment

Verified payment confirmations are added to the transactional outbox. A timer publishes outbox messages to the `jadwalin-outbox` Storage Queue, and the queue worker uses Azure Communication Services Email with `DefaultAzureCredential`. Configure `JADWALIN_EMAIL_PROVIDER=acs`, `JADWALIN_ACS_EMAIL_ENDPOINT` (HTTPS), `JADWALIN_ACS_EMAIL_SENDER` (an address on a verified sender domain), and `JADWALIN_STORAGE_ACCOUNT_NAME`; grant the Function App identity the required Storage Queue and ACS data-plane roles. No access key is stored in the application. The adapter fails closed when configuration is missing. Delivery is at-least-once, so consumers and operations must account for rare duplicate email after a worker crash between provider acceptance and database acknowledgement.

Do not provision or deploy until reviewed and approved separately. The current workflow validates code and Bicep and can run an Azure `what-if` preview; it does not provision infrastructure or deploy the app. Before a production release, validate the database migrations, OIDC callback/user flow, sandbox payment and split callbacks, event-to-outbox publication and email delivery, privacy/terms, support ownership, monitoring, backups/restore, and required regional/cost controls.
