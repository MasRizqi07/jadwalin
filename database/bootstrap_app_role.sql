\set ON_ERROR_STOP on
\getenv app_password JADWALIN_APP_PASSWORD
SELECT length(:'app_password') > 0 AS app_password_is_set \gset
\if :app_password_is_set
\else
\echo JADWALIN_APP_PASSWORD must be set to a non-empty value.
\quit 1
\endif

SELECT CASE
  WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jadwalin_app')
    THEN format(
      'ALTER ROLE jadwalin_app WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
      :'app_password'
    )
  ELSE format(
    'CREATE ROLE jadwalin_app LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
    :'app_password'
  )
END
\gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO jadwalin_app', current_database())
\gexec

GRANT USAGE ON SCHEMA public TO jadwalin_app;
GRANT SELECT ON categories, tenants, listings, schedules, slot_holds, bookings, public_available_slots,
  tenant_users, payment_attempts, business_applications, payment_split_events, refund_requests, outbox,
  booking_events, reviews TO jadwalin_app;
GRANT INSERT, UPDATE, DELETE ON slot_holds, schedules, tenant_users TO jadwalin_app;
GRANT INSERT, UPDATE ON bookings, payment_attempts, booking_events,
  business_applications, tenants, payment_split_events, refund_requests, listings, outbox TO jadwalin_app;
GRANT INSERT ON categories, reviews TO jadwalin_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO jadwalin_app;
