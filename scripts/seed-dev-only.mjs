import { Client } from 'pg';

const isDev = process.env.NODE_ENV === 'development';
const confirmed = process.argv.includes('--confirm-dev-seed');
const databaseUrl = process.env.JADWALIN_MIGRATION_DATABASE_URL || process.env.JADWALIN_DATABASE_URL;

if (!isDev || !confirmed || !databaseUrl) {
  console.error('Refused: dev seed requires NODE_ENV=development, --confirm-dev-seed, and a loopback database URL.');
  process.exit(1);
}

const parsedUrl = new URL(databaseUrl);
if (!['localhost', '127.0.0.1', '::1'].includes(parsedUrl.hostname)) {
  console.error('Refused: dev seed may only run against a loopback PostgreSQL host.');
  process.exit(1);
}

async function main() {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    const tenant = await client.query(
      `INSERT INTO tenants (name, is_demo, status, xendit_account_id)
       VALUES ('Studio Demonstrasi Jakarta', true, 'active', 'demo_merchant_jkt_001')
       ON CONFLICT (xendit_account_id) WHERE xendit_account_id IS NOT NULL DO UPDATE SET name = EXCLUDED.name
       RETURNING id`
    );
    const tenantId = tenant.rows[0].id;
    await client.query(
      `INSERT INTO tenant_users (tenant_id, principal_id, role)
       VALUES ($1::uuid, 'entra-external-id:dev-owner', 'owner')
       ON CONFLICT DO NOTHING`,
      [tenantId]
    );

    const demoListings = [
      {
        category: 'Rambut',
        name: 'Pangkas & Perawatan Rambut Tebet (Demo)',
        area: 'Tebet',
        description: 'Layanan demonstrasi lokal untuk menguji alur pemesanan slot WIB dan checkout Jadwalin.',
        durationMinutes: 45,
        priceIdr: 85000
      },
      {
        category: 'Kesehatan',
        name: 'Pijat Refleksi & Relaksasi Kemang (Demo)',
        area: 'Kemang',
        description: 'Layanan demonstrasi lokal untuk menguji filter kategori, slot berjadwal, dan ulasan pasca-booking.',
        durationMinutes: 60,
        priceIdr: 145000
      },
      {
        category: 'Perbaikan',
        name: 'Servis AC & Perawatan Unit Kelapa Gading (Demo)',
        area: 'Kelapa Gading',
        description: 'Layanan demonstrasi kunjungan teknisi dengan jadwal pasti dan konfirmasi transparan.',
        durationMinutes: 90,
        priceIdr: 175000
      }
    ];

    for (const item of demoListings) {
      await client.query(`INSERT INTO categories (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, [item.category]);
      const cat = await client.query(`SELECT id FROM categories WHERE name = $1`, [item.category]);
      const existing = await client.query(
        `SELECT id FROM listings WHERE tenant_id = $1::uuid AND name = $2`,
        [tenantId, item.name]
      );
      let listingId = existing.rows[0]?.id;
      if (!listingId) {
        const inserted = await client.query(
          `INSERT INTO listings (tenant_id, category_id, name, city, area, description, duration_minutes, price_idr, is_demo, status)
           VALUES ($1::uuid, $2::uuid, $3, 'Jakarta', $4, $5, $6, $7, true, 'active')
           RETURNING id`,
          [tenantId, cat.rows[0].id, item.name, item.area, item.description, item.durationMinutes, item.priceIdr]
        );
        listingId = inserted.rows[0].id;
      }

      const tomorrow = new Date(Date.now() + 24 * 60 * 60_000);
      for (const hourUtc of [3, 5, 8]) {
        const start = new Date(Date.UTC(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth(), tomorrow.getUTCDate(), hourUtc, 0, 0));
        const end = new Date(start.getTime() + item.durationMinutes * 60_000);
        const conflict = await client.query(
          `SELECT 1 FROM schedules WHERE listing_id = $1::uuid AND starts_at < $3 AND ends_at > $2 LIMIT 1`,
          [listingId, start, end]
        );
        if (!conflict.rowCount) {
          await client.query(
            `INSERT INTO schedules (tenant_id, listing_id, starts_at, ends_at) VALUES ($1::uuid, $2::uuid, $3, $4)`,
            [tenantId, listingId, start, end]
          );
        }
      }
    }

    await client.query('COMMIT');
    console.log('Seeded development-only demo listings (all flagged is_demo=true).');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Dev seed failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
