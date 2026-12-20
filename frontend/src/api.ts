import type {
  AdminOutboxRecord, AdminOverview, AdminTenant, AuthPrincipal, BookingReceipt,
  BusinessApplication, DiscoverySort, Listing, ListingStatus, PaymentReconciliation,
  RefundRequest, Review, Slot, TenantBooking, TenantLedger, TenantListing,
  TenantMembership, TenantStaffMember, TenantStatus
} from './types';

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

export type ListingFilters = {
  city?: string;
  category?: string;
  area?: string;
  q?: string;
  id?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: DiscoverySort;
  page?: number;
  limit?: number;
};

export function getListings(filters: ListingFilters = {}): Promise<{
  city: string;
  items: Listing[];
  total?: number;
  page?: number;
  totalPages?: number;
  categories?: string[];
  areas?: string[];
  demo: boolean;
  message?: string;
}> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return request(`/discovery${query.size ? `?${query}` : ''}`);
}

export async function getAvailability(listingId: string): Promise<Slot[]> {
  const data = await request<{ items: Slot[] }>(`/listings/${encodeURIComponent(listingId)}/availability`);
  return data.items;
}

export async function getListingReviews(listingId: string): Promise<Review[]> {
  const data = await request<{ items: Review[] }>(`/listings/${encodeURIComponent(listingId)}/reviews`);
  return data.items;
}

export async function submitReview(input: {
  bookingId: string; customerEmail: string; rating: number; comment: string;
}): Promise<Review> {
  const data = await request<{ review: Review }>('/reviews', { method: 'POST', body: JSON.stringify(input) });
  return data.review;
}

export async function lookupBooking(input: { bookingCodeOrId: string; customerEmail: string }): Promise<BookingReceipt> {
  const data = await request<{ receipt: BookingReceipt }>('/bookings/lookup', { method: 'POST', body: JSON.stringify(input) });
  return data.receipt;
}

export function holdSlot(listingId: string, slotId: string): Promise<{ holdId: string; expiresAt: string; tenantId: string; status: 'held' }> {
  return request('/bookings/hold', {
    method: 'POST',
    body: JSON.stringify({ listingId, slotId })
  });
}

export function createCheckout(input: {
  holdId: string; tenantId: string; customerName: string; customerEmail: string; customerPhone: string;
}): Promise<{ bookingId: string; bookingCode?: string; checkoutUrl: string; status: 'pending_payment' }> {
  return request('/checkout', { method: 'POST', body: JSON.stringify(input) });
}

export function getCheckoutStatus(bookingId: string): Promise<{
  bookingStatus: string; paymentStatus: string; splitStatus: string; bookingCode?: string;
}> {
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

export async function getTenantBookings(tenantId: string, filters?: { status?: string; q?: string }): Promise<TenantBooking[]> {
  const query = new URLSearchParams();
  if (filters?.status) query.set('status', filters.status);
  if (filters?.q) query.set('q', filters.q);
  const result = await request<{ items: TenantBooking[] }>(
    `/tenant/${encodeURIComponent(tenantId)}/bookings${query.size ? `?${query}` : ''}`
  );
  return result.items;
}

export async function updateTenantBookingStatus(tenantId: string, bookingId: string, status: 'completed' | 'no_show'): Promise<void> {
  await request(`/tenant/${encodeURIComponent(tenantId)}/bookings/${encodeURIComponent(bookingId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status })
  });
}

export async function getTenantLedger(tenantId: string): Promise<TenantLedger> {
  const result = await request<{ ledger: TenantLedger }>(`/tenant/${encodeURIComponent(tenantId)}/ledger`);
  return result.ledger;
}

export async function getTenantListings(tenantId: string): Promise<TenantListing[]> {
  const result = await request<{ items: TenantListing[] }>(`/tenant/${encodeURIComponent(tenantId)}/listings`);
  return result.items;
}

export async function createTenantListing(
  tenantId: string,
  input: { name: string; category: string; city: string; area: string; description: string; durationMinutes: number; priceIdr: number }
): Promise<TenantListing> {
  const result = await request<{ listing: TenantListing }>(`/tenant/${encodeURIComponent(tenantId)}/listings`, {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return result.listing;
}

export async function updateTenantListing(
  tenantId: string,
  listingId: string,
  input: Partial<{ name: string; category: string; area: string; description: string; durationMinutes: number; priceIdr: number; status: ListingStatus }>
): Promise<TenantListing> {
  const result = await request<{ listing: TenantListing }>(
    `/tenant/${encodeURIComponent(tenantId)}/listings/${encodeURIComponent(listingId)}`,
    { method: 'PATCH', body: JSON.stringify(input) }
  );
  return result.listing;
}

export async function addTenantAvailability(tenantId: string, listingId: string, startsAt: string | string[]): Promise<Slot[]> {
  const payload = Array.isArray(startsAt) ? startsAt : [startsAt];
  const result = await request<{ items: Slot[] }>(
    `/tenant/${encodeURIComponent(tenantId)}/listings/${encodeURIComponent(listingId)}/availability`,
    { method: 'POST', body: JSON.stringify({ startsAt: payload }) }
  );
  return result.items;
}

export async function deleteTenantAvailability(tenantId: string, listingId: string, slotId: string): Promise<void> {
  await request(
    `/tenant/${encodeURIComponent(tenantId)}/listings/${encodeURIComponent(listingId)}/availability/${encodeURIComponent(slotId)}`,
    { method: 'DELETE' }
  );
}

export async function getTenantStaff(tenantId: string): Promise<TenantStaffMember[]> {
  const result = await request<{ items: TenantStaffMember[] }>(`/tenant/${encodeURIComponent(tenantId)}/staff`);
  return result.items;
}

export async function addTenantStaff(tenantId: string, input: { memberPrincipalId: string; role: 'owner' | 'staff' }): Promise<TenantStaffMember> {
  const result = await request<{ member: TenantStaffMember }>(`/tenant/${encodeURIComponent(tenantId)}/staff`, {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return result.member;
}

export async function removeTenantStaff(tenantId: string, principalId: string): Promise<void> {
  const query = new URLSearchParams({ principalId });
  await request(`/tenant/${encodeURIComponent(tenantId)}/staff?${query}`, { method: 'DELETE' });
}

export async function getOwnBusinessApplication(): Promise<BusinessApplication | null> {
  const result = await request<{ application: BusinessApplication | null }>('/business-applications/me');
  return result.application;
}

export async function submitBusinessApplication(
  input: Omit<BusinessApplication, 'id' | 'status' | 'submittedAt' | 'reviewNotes'>
): Promise<BusinessApplication> {
  const result = await request<{ application: BusinessApplication }>('/business-applications', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return result.application;
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const result = await request<{ overview: AdminOverview }>('/admin/overview');
  return result.overview;
}

export async function getAdminTenants(): Promise<AdminTenant[]> {
  const result = await request<{ items: AdminTenant[] }>('/admin/tenants');
  return result.items;
}

export async function updateAdminTenantStatus(tenantId: string, input: { status: TenantStatus; reason?: string }): Promise<AdminTenant> {
  const result = await request<{ tenant: AdminTenant }>(`/admin/tenants/${encodeURIComponent(tenantId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
  return result.tenant;
}

export async function getAdminOutbox(): Promise<AdminOutboxRecord[]> {
  const result = await request<{ items: AdminOutboxRecord[] }>('/admin/outbox');
  return result.items;
}

export async function requeueAdminOutbox(outboxId: string): Promise<void> {
  await request(`/admin/outbox/${encodeURIComponent(outboxId)}/requeue`, { method: 'POST', body: '{}' });
}

export async function getAdminBusinessApplications(status: 'pending_review' | 'approved' | 'rejected' | 'all' = 'pending_review'): Promise<BusinessApplication[]> {
  const query = new URLSearchParams({ status });
  const result = await request<{ items: BusinessApplication[] }>(`/admin/business-applications?${query}`);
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

export async function requestRefund(input: { bookingId: string; customerEmail: string; reason: string }): Promise<RefundRequest> {
  const result = await request<{ refund: RefundRequest }>('/refunds', { method: 'POST', body: JSON.stringify(input) });
  return result.refund;
}

export async function getAdminRefundRequests(status: 'open' | 'resolved' | 'all' = 'open'): Promise<RefundRequest[]> {
  const query = new URLSearchParams({ status });
  const result = await request<{ items: RefundRequest[] }>(`/admin/refunds?${query}`);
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
