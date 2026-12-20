export type Listing = {
  id: string;
  tenantId: string;
  name: string;
  category: string;
  city: string;
  area: string;
  description: string;
  durationMinutes: number;
  priceIdr: number;
  demo: boolean;
};

export type Slot = { id: string; startAt: string; endAt: string };
export type Hold = { holdId: string; expiresAt: string; tenantId: string; status: 'held' };

export type AuthPrincipal = {
  identityProvider: string;
  userId: string;
  userDetails: string;
  userRoles: string[];
};

export type BusinessApplication = {
  id: string;
  businessName: string;
  category: string;
  city: string;
  area: string;
  description: string;
  contactEmail: string;
  contactPhone: string;
  status: 'pending_review' | 'approved' | 'rejected';
  submittedAt: string;
};

export type TenantMembership = { tenantId: string; role: 'owner' | 'staff'; name: string };
export type TenantListing = Omit<Listing, 'demo'>;
export type TenantBooking = { id: string; serviceName: string; status: string; slotStart: string; amountIdr: number | null };
export type RefundRequest = {
  id: string;
  bookingId: string;
  serviceName: string;
  status: string;
  reason: string;
  requestedAt: string;
  splitStatus: string;
};
export type PaymentReconciliation = {
  paymentAttemptId: string;
  bookingId: string;
  serviceName: string;
  amountIdr: number;
  updatedAt: string;
};
