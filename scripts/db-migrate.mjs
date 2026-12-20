import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Client } from 'pg';

const databaseUrl = process.env.JADWALIN_MIGRATION_DATABASE_URL || process.env.JADWALIN_DATABASE_URL;
if (!databaseUrl) {
  console.error('Set JADWALIN_MIGRATION_DATABASE_URL (or JADWALIN_DATABASE_URL for local dev) before running migrations.');
  process.exit(1);
}

const appPassword = process.env.JADWALIN_APP_PASSWORD;
const migrationsDir = resolve('database/migrations');

async function main() {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    if (appPassword) {
      const escaped = appPassword.replaceAll("'", "''");
      await client.query(`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jadwalin_app') THEN
            EXECUTE format('ALTER ROLE jadwalin_app WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS', '${escaped}');
          ELSE
            EXECUTE format('CREATE ROLE jadwalin_app LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS', '${escaped}');
          END IF;
        END $$;
      `);
      console.log('ensure jadwalin_app role (NOBYPASSRLS)');
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const entries = (await readdir(migrationsDir))
      .filter((name) => /^\d+_.+\.sql$/.test(name))
      .sort();

    for (const file of entries) {
      const existing = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [file]);
      if (existing.rowCount) {
        console.log(`skip  ${file} (already applied)`);
        continue;
      }
      const sql = await readFile(resolve(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`apply ${file}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    if (appPassword) {
      const dbResult = await client.query('SELECT current_database() AS name');
      const dbName = String(dbResult.rows[0].name).replaceAll('"', '""');
      await client.query(`GRANT CONNECT ON DATABASE "${dbName}" TO jadwalin_app`);
      await client.query(`
        GRANT USAGE ON SCHEMA public TO jadwalin_app;
        GRANT SELECT ON categories, tenants, listings, schedules, slot_holds, bookings, public_available_slots,
          tenant_users, payment_attempts, business_applications, payment_split_events, refund_requests, outbox,
          booking_events, reviews TO jadwalin_app;
        GRANT INSERT, UPDATE, DELETE ON slot_holds, schedules, tenant_users TO jadwalin_app;
        GRANT INSERT, UPDATE ON bookings, payment_attempts, booking_events,
          business_applications, tenants, payment_split_events, refund_requests, listings, outbox TO jadwalin_app;
        GRANT INSERT ON categories, reviews TO jadwalin_app;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO jadwalin_app;
      `);
      console.log('bootstrap jadwalin_app least-privilege grants');
    } else {
      console.log('note  JADWALIN_APP_PASSWORD not set; skipped jadwalin_app role bootstrap');
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
