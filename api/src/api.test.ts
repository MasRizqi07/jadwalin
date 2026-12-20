import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiHandlers } from './functions/api.js';
import { DatabaseUnavailable, type JadwalinRepository } from './domain/postgres.js';

const listingId = '32ed9a2c-fb81-4dec-845a-388214f461b0';
const tenantId = '7430f986-4188-4bf8-9d4b-5a1fe53e59a0';
const holdId = '4e899da6-06e5-4e27-b771-c018ae124a61';
const bookingId = '913665fc-8da8-47c0-93d6-8a11e20ecdc4';
function principalHeader(roles: string[] = ['authenticated'], email = 'owner@example.test') {
  return Buffer.from(JSON.stringify({
    identityProvider: 'entra-external-id', userId: 'external-user-id', userDetails: email, userRoles: roles
  })).toString('base64');
}
function request(options: {
  query?: Record<string, string>;
  params?: Record<string, string>;
  body?: unknown;
  headers?: Record<string, string>;
  rawBody?: string;
  url?: string;
} = {}) {
  return {
    query: new URLSearchParams(options.query),
    params: options.params ?? {},
    url: options.url ?? 'http://127.0.0.1:7071/api/v1/test',
    headers: new Headers(options.headers),
    json: async () => options.body,
    text: async () => options.rawBody ?? (options.body === undefined ? '' : JSON.stringify(options.body))
  };
}

function responseBody(response: { jsonBody?: unknown }) {
  return response.jsonBody as Record<string, unknown>;
}

function repository(): JadwalinRepository {
  return {
    healthCheck: vi.fn(async () => undefined),
    discover: vi.fn(async () => []),
    availability: vi.fn(async () => [{ id: '5c6e15c8-e1fc-4ed8-b263-2202b505e62a', startAt: '2026-12-19T02:00:00.000Z', endAt: '2026-12-19T02:45:00.000Z' }]),
    createHold: vi.fn(async () => ({ id: holdId, expiresAt: '2026-12-19T02:10:00.000Z', tenantId })),
    createCheckoutIntent: vi.fn(async () => ({
      bookingId, tenantId, amountIdr: 100_000, merchantAccountId: 'merchant-account-id',
      serviceName: 'Pangkas Rambut', customer: { name: 'Rani', email: 'rani@example.test', phone: '+628123456789' }
    })),
    saveCheckoutSession: vi.fn(async () => undefined),
    getCheckoutStatus: vi.fn(async () => ({ bookingStatus: 'confirmed', paymentStatus: 'paid', splitStatus: 'completed' })),
    recordPaymentWebhook: vi.fn(async () => 'recorded' as const),
    recordSplitWebhook: vi.fn(async () => 'recorded' as const),
    listTenantMemberships: vi.fn(async () => []),
    getTenantBookings: vi.fn(async () => []),
    getTenantListings: vi.fn(async () => []),
    createTenantListing: vi.fn(async (input) => ({
      id: listingId, tenantId: input.tenantId, name: input.name, category: input.category,
      city: input.city, area: input.area, description: input.description,
      durationMinutes: input.durationMinutes, priceIdr: input.priceIdr
    })),
    addTenantAvailability: vi.fn(async () => [{
      id: '5c6e15c8-e1fc-4ed8-b263-2202b505e62a',
      startAt: '2026-12-19T02:00:00.000Z', endAt: '2026-12-19T02:45:00.000Z'
    }]),
    createBusinessApplication: vi.fn(async (input) => ({
      id: 'e627b958-95ba-46ec-8e8f-f870fa81b8df',
      businessName: input.businessName, category: input.category, city: input.city, area: input.area,
      description: input.description, contactEmail: input.contactEmail, contactPhone: input.contactPhone,
      status: 'pending_review' as const, submittedAt: '2026-12-19T02:00:00.000Z'
    })),
    getOwnBusinessApplication: vi.fn(async () => undefined),
    listBusinessApplications: vi.fn(async () => []),
    reviewBusinessApplication: vi.fn(async () => undefined),
    createRefundRequest: vi.fn(async () => undefined),
    listRefundRequests: vi.fn(async () => []),
    resolveRefundRequest: vi.fn(async () => true),
    listPaymentReconciliations: vi.fn(async () => []),
    resolvePaymentReconciliation: vi.fn(async () => true),
    claimOutboxBatch: vi.fn(async () => []),
    markOutboxPublished: vi.fn(async () => undefined),
    releaseOutboxPublication: vi.fn(async () => undefined),
    claimOutboxDelivery: vi.fn(async () => 'claimed' as const),
    markOutboxDelivered: vi.fn(async () => undefined),
    releaseOutboxDelivery: vi.fn(async () => undefined)
  };
}

const configuredXendit = {
  secretKey: 'secret-test-key',
  splitRuleId: 'splitru_test',
  platformAccountId: 'platform-account-id',
  webhookToken: 'payment-callback-token',
  splitWebhookToken: 'split-callback-token',
  minimumBookingIdr: 25_000,
  publicOrigin: 'https://jadwalin.example'
};

describe('HTTP API endpoint smoke coverage', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('JADWALIN_ALLOW_PAYMENT_SIMULATOR', 'true');
  });

  it('health responds only after a real repository health check', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo);
    const response = await handlers.health();
    expect(response.status).toBe(200);
    expect(responseBody(response)).toMatchObject({ status: 'ok', database: 'connected' });
    expect(repo.healthCheck).toHaveBeenCalledOnce();
    expect((await createApiHandlers(() => { throw new Error('connection refused'); }).health()).status).toBe(503);
  });

  it('discovery returns repository records and validates filters', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo);
    const response = await handlers.discovery(request({ query: { city: 'Jakarta', q: 'layanan' } }));
    expect(response.status).toBe(200);
    expect(responseBody(response).items).toEqual([]);
    expect(repo.discover).toHaveBeenCalledWith({ city: 'Jakarta', q: 'layanan' });
    expect((await handlers.discovery(request({ query: { city: '' } }))).status).toBe(400);
  });

  it('availability reads scheduled slots and rejects invalid identifiers/dates', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo);
    const response = await handlers.availability(request({
      params: { listingId },
      query: { from: '2026-12-19T00:00:00Z', to: '2026-12-20T00:00:00Z' }
    }));
    expect(response.status).toBe(200);
    expect(responseBody(response)).toMatchObject({ listingId, timeZone: 'Asia/Jakarta' });
    expect(repo.availability).toHaveBeenCalledOnce();
    expect((await handlers.availability(request({ params: { listingId: 'not-a-uuid' } }))).status).toBe(400);
    expect((await handlers.availability(request({ params: { listingId }, query: { from: 'bad' } }))).status).toBe(400);
  });

  it('holds a real repository slot and includes its tenant scope', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo);
    const response = await handlers.hold(request({ body: { listingId, slotId: '5c6e15c8-e1fc-4ed8-b263-2202b505e62a' } }));
    expect(response.status).toBe(201);
    expect(responseBody(response)).toMatchObject({ holdId, tenantId, status: 'held' });
    expect(repo.createHold).toHaveBeenCalledWith(listingId, '5c6e15c8-e1fc-4ed8-b263-2202b505e62a');
  });

  it('starts a hosted Xendit session only after a valid hold and configured split', async () => {
    const repo = repository();
    const createSession = vi.fn(async () => ({ id: 'ps-test', url: 'https://xen.to/checkout-test' }));
    const handlers = createApiHandlers(() => repo, { xenditConfiguration: configuredXendit, createSession });
    const response = await handlers.checkout(request({
      body: { holdId, tenantId, customerName: 'Rani', customerEmail: 'rani@example.test', customerPhone: '08123456789' }
    }));
    expect(response.status).toBe(201);
    expect(responseBody(response)).toMatchObject({ bookingId, checkoutUrl: 'https://xen.to/checkout-test', status: 'pending_payment' });
    expect(repo.createCheckoutIntent).toHaveBeenCalledWith(expect.objectContaining({
      holdId, tenantId, commissionIdr: 10_000, minimumAmountIdr: 25_000,
      customer: expect.objectContaining({ phone: '+628123456789' })
    }));
    expect(createSession).toHaveBeenCalledOnce();
    expect(repo.saveCheckoutSession).toHaveBeenCalledWith(tenantId, bookingId, 'ps-test', 'https://xen.to/checkout-test');
  });

  it('does not create payment sessions when provider configuration is incomplete', async () => {
    const createSession = vi.fn();
    const handlers = createApiHandlers(() => repository(), { createSession });
    const response = await handlers.checkout(request({ body: { holdId, tenantId } }));
    expect(response.status).toBe(400);
    expect(createSession).not.toHaveBeenCalled();
    const configuredHandlers = createApiHandlers(() => repository(), { xenditConfiguration: { ...configuredXendit, splitRuleId: undefined }, createSession });
    expect((await configuredHandlers.checkout(request({
      body: { holdId, tenantId, customerName: 'Rani', customerEmail: 'rani@example.test', customerPhone: '08123456789' }
    }))).status).toBe(503);
    expect(createSession).not.toHaveBeenCalled();
  });

  it('verifies payment webhooks before changing local payment state', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo, { xenditConfiguration: configuredXendit });
    const body = {
      event: 'payment.capture',
      business_id: 'merchant-account-id',
      data: { payment_id: 'py-test', reference_id: bookingId, request_amount: 100_000, currency: 'IDR', status: 'SUCCEEDED' }
    };
    expect((await handlers.paymentWebhook(request({ body }))).status).toBe(401);
    const response = await handlers.paymentWebhook(request({
      body, headers: { 'x-callback-token': configuredXendit.webhookToken }
    }));
    expect(response.status).toBe(200);
    expect(responseBody(response)).toMatchObject({ status: 'recorded' });
    expect(repo.recordPaymentWebhook).toHaveBeenCalledWith({
      referenceId: bookingId, paymentId: 'py-test', businessId: 'merchant-account-id', amountIdr: 100_000, success: true
    });
  });

  it('accepts split status only for the configured platform account and rule', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo, { xenditConfiguration: configuredXendit });
    const body = {
      event: 'split.payment', business_id: 'merchant-account-id',
      data: {
        id: 'split-event-id', split_rule_id: configuredXendit.splitRuleId, payment_reference_id: bookingId,
        source_account_id: 'merchant-account-id', destination_account_id: configuredXendit.platformAccountId, status: 'FAILED'
      }
    };
    const response = await handlers.splitWebhook(request({
      body, headers: { 'x-callback-token': configuredXendit.splitWebhookToken }
    }));
    expect(response.status).toBe(200);
    expect(repo.recordSplitWebhook).toHaveBeenCalledWith(expect.objectContaining({
      referenceId: bookingId, splitId: 'split-event-id', status: 'FAILED'
    }));
    const mismatched = await handlers.splitWebhook(request({
      body: { ...body, data: { ...body.data, destination_account_id: 'other-account' } },
      headers: { 'x-callback-token': configuredXendit.splitWebhookToken }
    }));
    expect(mismatched.status).toBe(409);
  });

  it('requires a trusted Static Web Apps principal for tenant APIs', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo);
    expect((await handlers.tenantMemberships(request())).status).toBe(401);
    expect((await handlers.tenantBookings(request({ params: { tenantId } }))).status).toBe(401);
    const authenticated = await handlers.tenantMemberships(request({ headers: { 'x-ms-client-principal': principalHeader() } }));
    expect(authenticated.status).toBe(200);
    expect(repo.listTenantMemberships).toHaveBeenCalledWith('entra-external-id:external-user-id');
  });

  it('lets authenticated tenant members manage listings and rejects malformed or unauthorized writes', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo);
    const body = {
      name: 'Pangkas rambut', category: 'Rambut', city: 'Jakarta', area: 'Tebet',
      description: 'Layanan pangkas rambut dengan pemesanan waktu yang mudah.',
      durationMinutes: 45, priceIdr: 100_000
    };
    expect((await handlers.createTenantListing(request({ body, params: { tenantId } }))).status).toBe(401);
    const created = await handlers.createTenantListing(request({
      body, params: { tenantId }, headers: { 'x-ms-client-principal': principalHeader() }
    }));
    expect(created.status).toBe(201);
    expect(repo.createTenantListing).toHaveBeenCalledWith(expect.objectContaining({
      principalId: 'entra-external-id:external-user-id', tenantId, priceIdr: 100_000
    }));
    expect((await handlers.createTenantListing(request({
      body: { ...body, durationMinutes: 0 }, params: { tenantId },
      headers: { 'x-ms-client-principal': principalHeader() }
    }))).status).toBe(400);
    const forbiddenHandlers = createApiHandlers(() => ({
      ...repo,
      createTenantListing: vi.fn(async () => { throw new Error('tenant_membership_required'); })
    }));
    expect((await forbiddenHandlers.createTenantListing(request({
      body, params: { tenantId }, headers: { 'x-ms-client-principal': principalHeader() }
    }))).status).toBe(403);

    const futureStart = new Date(Date.now() + 7 * 86400000);
    const schedule = await handlers.addTenantAvailability(request({
      body: { startsAt: [futureStart.toISOString()] },
      params: { tenantId, listingId }, headers: { 'x-ms-client-principal': principalHeader() }
    }));
    expect(schedule.status).toBe(201);
    expect(repo.addTenantAvailability).toHaveBeenCalledWith(expect.objectContaining({
      principalId: 'entra-external-id:external-user-id', tenantId, listingId,
      startsAt: [futureStart]
    }));
    expect((await handlers.addTenantAvailability(request({
      body: { startsAt: ['2020-01-01T02:00:00.000Z'] },
      params: { tenantId, listingId }, headers: { 'x-ms-client-principal': principalHeader() }
    }))).status).toBe(400);
    const conflictHandlers = createApiHandlers(() => ({
      ...repo,
      addTenantAvailability: vi.fn(async () => { throw new Error('schedule_slot_conflict'); })
    }));
    expect((await conflictHandlers.addTenantAvailability(request({
      body: { startsAt: [new Date(Date.now() + 8 * 86400000).toISOString()] },
      params: { tenantId, listingId }, headers: { 'x-ms-client-principal': principalHeader() }
    }))).status).toBe(409);
    expect((await handlers.tenantListings(request({
      params: { tenantId }, headers: { 'x-ms-client-principal': principalHeader() }
    }))).status).toBe(200);
  });

  it('requires the Static Web Apps administrator role for onboarding decisions', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo);
    const ordinaryUser = await handlers.adminApplications(request({ headers: { 'x-ms-client-principal': principalHeader() } }));
    expect(ordinaryUser.status).toBe(403);
    const admin = await handlers.adminApplications(request({
      headers: { 'x-ms-client-principal': principalHeader(['authenticated', 'administrator']) }
    }));
    expect(admin.status).toBe(200);
    expect(repo.listBusinessApplications).toHaveBeenCalledOnce();
  });

  it('binds business applications to the authenticated email identity', async () => {
    const repo = repository();
    const handlers = createApiHandlers(() => repo);
    const body = {
      businessName: 'Kedai Rambut', category: 'Rambut', city: 'Jakarta', area: 'Tebet',
      description: 'Layanan pangkas rambut dengan pemesanan waktu yang mudah.',
      contactEmail: 'someone-else@example.test', contactPhone: '08123456789'
    };
    const mismatch = await handlers.createBusinessApplication(request({
      body, headers: { 'x-ms-client-principal': principalHeader() }
    }));
    expect(mismatch.status).toBe(400);
    expect(repo.createBusinessApplication).not.toHaveBeenCalled();
    const accepted = await handlers.createBusinessApplication(request({
      body: { ...body, contactEmail: 'owner@example.test' },
      headers: { 'x-ms-client-principal': principalHeader() }
    }));
    expect(accepted.status).toBe(201);
    expect(repo.createBusinessApplication).toHaveBeenCalledWith(expect.objectContaining({
      principalId: 'entra-external-id:external-user-id',
      contactPhone: '+628123456789'
    }));
  });

  it('keeps the payment simulator pending and denies it outside explicit development/test', async () => {
    const handlers = createApiHandlers(() => repository());
    const pending = await handlers.paymentSimulator('test', 'true', request());
    expect(pending.status).toBe(200);
    expect(responseBody(pending)).toMatchObject({ status: 'pending', realPayment: false });
    expect((await handlers.paymentSimulator('production', 'true', request())).status).toBe(403);
    expect((await handlers.paymentSimulator('test', 'false', request())).status).toBe(403);
    expect((await handlers.paymentSimulator('', 'true', request())).status).toBe(403);
    expect((await handlers.paymentSimulator('development', 'true', request({ url: 'https://jadwalin.azurewebsites.net/api/v1/payment/simulate' }))).status).toBe(403);
    vi.stubEnv('WEBSITE_SITE_NAME', 'production-app');
    expect((await handlers.paymentSimulator('development', 'true', request())).status).toBe(403);
    vi.unstubAllEnvs();
  });

  it('returns an explicit database configuration error instead of demo responses', async () => {
    const handlers = createApiHandlers(() => { throw new DatabaseUnavailable(); });
    expect((await handlers.discovery(request())).status).toBe(503);
    expect(responseBody(await handlers.discovery(request()))).toHaveProperty('error', 'database_not_configured');
  });
});
