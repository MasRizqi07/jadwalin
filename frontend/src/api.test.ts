import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createCheckout, getAuthPrincipal, getAvailability, getListings, holdSlot } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('typed API client', () => {
  it('uses the live discovery API and sends filters as query parameters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      city: 'Jakarta', items: [], demo: false
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(getListings({ city: 'Jakarta', q: 'pijat' })).resolves.toMatchObject({ city: 'Jakarta', items: [] });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/discovery?city=Jakarta&q=pijat');
  });

  it('does not invent availability or hold confirmations when the API fails', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'database_unavailable', message: 'Data belum tersedia.' }), { status: 503 })));
    await expect(getAvailability('listing-id')).resolves.toEqual([]);
    await expect(holdSlot('listing-id', 'slot-id')).rejects.toMatchObject({ status: 503, code: 'database_unavailable' });
  });

  it('surfaces payment-disabled checkout responses as errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: 'payment_provider_not_configured', message: 'Checkout belum dikonfigurasi.'
    }), { status: 503, headers: { 'content-type': 'application/json' } })));
    await expect(createCheckout({
      holdId: 'hold-id', tenantId: 'tenant-id', customerName: 'Rani',
      customerEmail: 'rani@example.test', customerPhone: '08123456789'
    }))
      .rejects.toBeInstanceOf(ApiError);
  });

  it('reads the Static Web Apps identity without inventing a logged-in user', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{
        identityProvider: 'entra-external-id', userId: 'user-id',
        userDetails: 'owner@example.test', userRoles: ['authenticated']
      }]), { status: 200 })));
    await expect(getAuthPrincipal()).resolves.toBeNull();
    await expect(getAuthPrincipal()).resolves.toMatchObject({
      identityProvider: 'entra-external-id', userDetails: 'owner@example.test', userRoles: ['authenticated']
    });
  });
});
