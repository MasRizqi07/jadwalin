export type ListingStatus = 'active' | 'paused' | 'archived';
export type TenantStatus = 'active' | 'suspended';
export type DiscoverySort = 'name' | 'price_asc' | 'price_desc' | 'newest' | 'rating';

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
  averageRating: number | null;
  reviewCount: number;
};

export type DiscoveryFilters = {
  city: string;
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

export type DiscoveryMetadata = {
  total: number;
  categories: string[];
  areas: string[];
};

export type AvailabilitySlot = {
  id: string;
  startAt: string;
  endAt: string;
};

export type CreatedHold = { id: string; expiresAt: string; tenantId: string };
export type CheckoutCustomer = { name: string; email: string; phone: string };
export type CheckoutIntent = {
  bookingId: string;
  bookingCode: string;
  tenantId: string;
  amountIdr: number;
  merchantAccountId: string;
  serviceName: string;
  customer: CheckoutCustomer;
  sessionId?: string;
  checkoutUrl?: string;
};

export type BookingTimelineEvent = {
  eventType: string;
  fromStatus: string | null;
  toStatus: string;
  createdAt: string;
};

export type BookingReceipt = {
  bookingId: string;
  bookingCode: string;
  listingId: string;
  serviceName: string;
  category: string;
  area: string;
  city: string;
  durationMinutes: number;
  slotStart: string;
  slotEnd: string;
  amountIdr: number | null;
  bookingStatus: string;
  paymentStatus: string;
  splitStatus: string;
  customerName: string;
  canReview: boolean;
  hasReviewed: boolean;
  events: BookingTimelineEvent[];
};

export type Review = {
  id: string;
  listingId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  createdAt: string;
};

export type TenantMembership = { tenantId: string; role: 'owner' | 'staff'; name: string };
export type TenantListing = Omit<Listing, 'demo'> & { status: ListingStatus };
export type TenantBooking = {
  id: string;
  bookingCode: string;
  serviceName: string;
  status: string;
  slotStart: string;
  slotEnd: string;
  amountIdr: number | null;
  commissionIdr: number;
  paymentStatus: string;
  splitStatus: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
};

export type TenantBookingFilters = {
  status?: string;
  q?: string;
  from?: Date;
  to?: Date;
};

export type TenantLedger = {
  paidBookingsCount: number;
  grossRevenueIdr: number;
  platformCommissionIdr: number;
  netMerchantBeforeFeesIdr: number;
  splitCompletedCount: number;
  splitFailedCount: number;
  refundedCount: number;
};

export type TenantStaffMember = {
  principalId: string;
  role: 'owner' | 'staff';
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
  reviewNotes?: string | null;
};

export type RefundRequest = {
  id: string;
  bookingId: string;
  serviceName: string;
  status: string;
  reason: string;
  requestedAt: string;
  splitStatus: string;
  reviewNotes?: string | null;
};

export type PaymentReconciliation = {
  paymentAttemptId: string;
  bookingId: string;
  serviceName: string;
  amountIdr: number;
  updatedAt: string;
};

export type AdminOverview = {
  activeTenants: number;
  suspendedTenants: number;
  activeListings: number;
  pendingApplications: number;
  openReconciliations: number;
  openRefunds: number;
  outboxPending: number;
  outboxDelivered: number;
  outboxStuck: number;
};

export type AdminTenant = {
  id: string;
  name: string;
  status: TenantStatus;
  xenditAccountId: string | null;
  suspendedReason: string | null;
  listingCount: number;
  bookingCount: number;
  createdAt: string;
};

export type AdminOutboxRecord = {
  id: string;
  eventType: string;
  recipientMasked: string;
  attemptCount: number;
  createdAt: string;
  publishedAt: string | null;
  deliveredAt: string | null;
  status: 'pending' | 'published' | 'delivered' | 'stuck';
};

export type OutboxEvent = { id: string; eventType: string; payload: unknown };
