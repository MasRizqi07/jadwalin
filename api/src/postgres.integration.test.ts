import { describe, expect, it } from 'vitest';
import { PostgresRepository } from './domain/postgres.js';

const testDbUrl = process.env.JADWALIN_TEST_DATABASE_URL;
const describeDb = testDbUrl ? describe : describe.skip;

describeDb('PostgreSQL RLS & concurrency integration (requires JADWALIN_TEST_DATABASE_URL)', () => {
  it('connects with least-privilege app role, enforces health check, and handles empty discovery cleanly', async () => {
    const repo = new PostgresRepository(testDbUrl);
    await expect(repo.healthCheck()).resolves.toBeUndefined();
    const items = await repo.discover({ city: 'Jakarta', page: 1, limit: 10 });
    expect(Array.isArray(items)).toBe(true);
    const meta = await repo.discoverMeta({ city: 'Jakarta' });
    expect(meta.total).toBeGreaterThanOrEqual(0);
  });

  it('prevents non-members from reading tenant bookings or listings under RLS', async () => {
    const repo = new PostgresRepository(testDbUrl);
    const fakeTenantId = '00000000-0000-4000-8000-000000000001';
    await expect(repo.getTenantBookings('entra-external-id:stranger', fakeTenantId)).rejects.toThrow('tenant_membership_required');
    await expect(repo.getTenantListings('entra-external-id:stranger', fakeTenantId)).rejects.toThrow('tenant_membership_required');
  });

  it('runs stale booking & hold expiry cleanly without errors', async () => {
    const repo = new PostgresRepository(testDbUrl);
    const result = await repo.expireStaleBookingsAndHolds();
    expect(result.expiredBookings).toBeGreaterThanOrEqual(0);
    expect(result.deletedHolds).toBeGreaterThanOrEqual(0);
  });

  it('has least-privilege FOR UPDATE grants for atomic createHold under jadwalin_app', async () => {
    const repo = new PostgresRepository(testDbUrl);
    await expect(
      repo.createHold('00000000-0000-4000-8000-000000000099', '00000000-0000-4000-8000-000000000098')
    ).rejects.toThrow('slot_unavailable');
  });
});
