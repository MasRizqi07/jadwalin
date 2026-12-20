import type { AuthPrincipal, BusinessApplication, Listing, PaymentReconciliation, RefundRequest, Slot, TenantBooking, TenantListing, TenantMembership } from './types';

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...init?.headers },
      cache: 'no-store'
    });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke API. Pastikan layanan API sedang berjalan.', 0, 'network_error');
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const data = body as { message?: unknown; error?: unknown } | undefined;
    throw new ApiError(
      typeof data?.message === 'string' ? data.message : `Permintaan gagal (HTTP ${response.status}).`,
      response.status,
      typeof data?.error === 'string' ? data.error : undefined
    );
  }
  return body as T;
}

export type ListingFilters = { city?: string; category?: string; q?: string; id?: string };

export function getListings(filters: ListingFilters = {}): Promise<{ city: string; items: Listing[]; demo: boolean; message?: string }> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  return request(`/discovery${query.size ? `?${query}` : ''}`);
}

export async function getAvailability(listingId: string): Promise<Slot[]> {
  const data = await request<{ items: Slot[] }>(`/listings/${encodeURIComponent(listingId)}/availability`);
  return data.items;
}

export function holdSlot(listingId: string, slotId: string): Promise<{ holdId: string; expiresAt: string; tenantId: string; status: 'held' }> {
  return request('/bookings/hold', {
    method: 'POST',
    body: JSON.stringify({ listingId, slotId })
  });
}

export function createCheckout(input: {
  holdId: string; tenantId: string; customerName: string; customerEmail: string; customerPhone: string;
}): Promise<{ bookingId: string; checkoutUrl: string; status: 'pending_payment' }> {
  return request('/checkout', { method: 'POST', body: JSON.stringify(input) });
}

export function getCheckoutStatus(bookingId: string): Promise<{ bookingStatus: string; paymentStatus: string; splitStatus: string }> {
  const query = new URLSearchParams({ bookingId });
  return request(`/checkout/status?${query}`);
}

export async function getAuthPrincipal(): Promise<AuthPrincipal | null> {
  let response: Response;
  try {
    response = await fetch('/.auth/me', { cache: 'no-store' });
  } catch {
    throw new ApiError('Tidak dapat memeriksa sesi login.', 0, 'auth_unavailable');
  }
  if (!response.ok) throw new ApiError(`Pemeriksaan login gagal (HTTP ${response.status}).`, response.status, 'auth_unavailable');
  const value: unknown = await response.json().catch(() => undefined);
  if (!Array.isArray(value) || !value.length || !value[0] || typeof value[0] !== 'object') return null;
  const candidate = value[0] as Partial<AuthPrincipal>;
  if (typeof candidate.identityProvider !== 'string' || typeof candidate.userId !== 'string') return null;
  return {
    identityProvider: candidate.identityProvider,
    userId: candidate.userId,
    userDetails: typeof candidate.userDetails === 'string' ? candidate.userDetails : '',
    userRoles: Array.isArray(candidate.userRoles) ? candidate.userRoles.filter((role): role is string => typeof role === 'string') : []
  };
}

export async function getTenantMemberships(): Promise<TenantMembership[]> {
  const result = await request<{ items: TenantMembership[] }>('/tenant/memberships');
  return result.items;
}

export async function getTenantBookings(tenantId: string): Promise<TenantBooking[]> {
  const result = await request<{ items: TenantBooking[] }>(`/tenant/${encodeURIComponent(tenantId)}/bookings`);
  return result.items;
}

export async function getTenantListings(tenantId: string): Promise<TenantListing[]> {
  const result = await request<{ items: TenantListing[] }>(`/tenant/${encodeURIComponent(tenantId)}/listings`);
  return result.items;
}

export async function createTenantListing(tenantId: string, input: Omit<TenantListing, 'id' | 'tenantId'>): Promise<TenantListing> {
  const result = await request<{ listing: TenantListing }>(`/tenant/${encodeURIComponent(tenantId)}/listings`, {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return result.listing;
}

export async function addTenantAvailability(tenantId: string, listingId: string, startsAt: string): Promise<Slot[]> {
  const result = await request<{ items: Slot[] }>(
    `/tenant/${encodeURIComponent(tenantId)}/listings/${encodeURIComponent(listingId)}/availability`,
    { method: 'POST', body: JSON.stringify({ startsAt: [startsAt] }) }
  );
  return result.items;
}

export async function getOwnBusinessApplication(): Promise<BusinessApplication | null> {
  const result = await request<{ application: BusinessApplication | null }>('/business-applications/me');
  return result.application;
}

export async function submitBusinessApplication(input: Omit<BusinessApplication, 'id' | 'status' | 'submittedAt'>): Promise<BusinessApplication> {
  const result = await request<{ application: BusinessApplication }>('/business-applications', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return result.application;
}

export async function getAdminBusinessApplications(): Promise<BusinessApplication[]> {
  const result = await request<{ items: BusinessApplication[] }>('/admin/business-applications');
  return result.items;
}

export async function reviewBusinessApplication(input: {
  id: string; decision: 'approved' | 'rejected'; xenditAccountId?: string; notes?: string;
}): Promise<void> {
  await request(`/admin/business-applications/${encodeURIComponent(input.id)}`, {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function requestRefund(input: { bookingId: string; reason: string }): Promise<RefundRequest> {
  const result = await request<{ refund: RefundRequest }>('/refunds', { method: 'POST', body: JSON.stringify(input) });
  return result.refund;
}

export async function getAdminRefundRequests(): Promise<RefundRequest[]> {
  const result = await request<{ items: RefundRequest[] }>('/admin/refunds');
  return result.items;
}

export async function getPaymentReconciliations(): Promise<PaymentReconciliation[]> {
  const result = await request<{ items: PaymentReconciliation[] }>('/admin/reconciliations');
  return result.items;
}

export async function resolvePaymentReconciliation(input: { paymentAttemptId: string; notes: string }): Promise<void> {
  await request(`/admin/reconciliations/${encodeURIComponent(input.paymentAttemptId)}`, {
    method: 'POST',
    body: JSON.stringify({ notes: input.notes })
  });
}

export async function resolveRefundRequest(input: { id: string; decision: 'refunded' | 'rejected'; notes: string }): Promise<void> {
  await request(`/admin/refunds/${encodeURIComponent(input.id)}`, { method: 'POST', body: JSON.stringify(input) });
}

export function simulatePayment(): Promise<{ status: 'pending'; warning: string; realPayment: false }> {
  return request('/payment/simulate', { method: 'POST', body: '{}' });
}

