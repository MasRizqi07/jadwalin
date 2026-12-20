import { app, type HttpRequest, type HttpResponseInit, type InvocationContext } from '@azure/functions';
import { z } from 'zod';
import { DatabaseUnavailable, getRepository, type JadwalinRepository } from '../domain/postgres.js';
import { hasRole, readStaticWebAppPrincipal } from '../domain/identity.js';
import { clientIpFromHeaders, SlidingWindowRateLimiter, type RateLimitConfig } from '../domain/rateLimit.js';
import {
  createXenditSession, isXenditConfigured, PLATFORM_COMMISSION_IDR, webhookTokenMatches,
  type XenditConfiguration
} from '../domain/xendit.js';

type RequestLike = Pick<HttpRequest, 'query' | 'params' | 'json' | 'url' | 'headers' | 'text'>;
type RepositoryFactory = () => JadwalinRepository;
type ApiDependencies = {
  xenditConfiguration?: XenditConfiguration;
  createSession?: typeof createXenditSession;
  rateLimiter?: SlidingWindowRateLimiter;
};

const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}): HttpResponseInit => ({
  status,
  headers: {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders
  },
  jsonBody: body
});

function databaseError(error: unknown): HttpResponseInit {
  if (error instanceof DatabaseUnavailable) {
    return json({ error: 'database_not_configured', message: 'PostgreSQL belum dikonfigurasi untuk layanan ini.' }, 503);
  }
  return json({ error: 'database_unavailable', message: 'Data belum dapat dimuat. Silakan coba kembali.' }, 503);
}

const RATE_LIMITS: Record<string, RateLimitConfig> = {
  hold: { windowMs: 60_000, max: 12 },
  checkout: { windowMs: 60_000, max: 10 },
  refund: { windowMs: 60_000, max: 5 },
  lookup: { windowMs: 60_000, max: 20 },
  review: { windowMs: 60_000, max: 5 }
};

const uuid = z.string().uuid();
const phoneRegex = /^\+?[0-9][0-9\s()-]{7,19}$/;

const checkoutSchema = z.object({
  holdId: uuid,
  tenantId: uuid,
  customerName: z.string().trim().min(2).max(100),
  customerEmail: z.string().trim().email().max(254),
  customerPhone: z.string().trim().regex(phoneRegex)
});

const applicationSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(100),
  area: z.string().trim().min(2).max(100),
  description: z.string().trim().min(20).max(2000),
  contactEmail: z.string().trim().email().max(254),
  contactPhone: z.string().trim().regex(phoneRegex)
});

const paymentWebhookSchema = z.object({
  event: z.enum(['payment.capture', 'payment.failure', 'payment.authorization']),
  business_id: z.string().min(1),
  data: z.object({
    payment_id: z.string().min(1),
    reference_id: z.string().min(1),
    request_amount: z.number().nonnegative(),
    currency: z.literal('IDR'),
    status: z.string().min(1)
  })
});

const splitWebhookSchema = z.object({
  event: z.literal('split.payment'),
  business_id: z.string().min(1),
  data: z.object({
    id: z.string().min(1),
    split_rule_id: z.string().min(1),
    payment_reference_id: z.string().min(1),
    source_account_id: z.string().min(1),
    destination_account_id: z.string().min(1),
    status: z.enum(['COMPLETED', 'FAILED'])
  })
});

const discoverySchema = z.object({
  city: z.string().trim().min(1).max(100).default('Jakarta'),
  category: z.string().trim().min(1).max(100).optional(),
  area: z.string().trim().min(1).max(100).optional(),
  q: z.string().trim().max(100).optional(),
  id: uuid.optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  sort: z.enum(['name', 'price_asc', 'price_desc', 'newest', 'rating']).optional(),
  page: z.coerce.number().int().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional()
});

const holdSchema = z.object({ listingId: uuid, slotId: uuid });

const lookupSchema = z.object({
  bookingCodeOrId: z.string().trim().min(6).max(64),
  customerEmail: z.string().trim().email().max(254)
});

const reviewSchema = z.object({
  bookingId: uuid,
  customerEmail: z.string().trim().email().max(254),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(5).max(1000)
});

const tenantListingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(100),
  area: z.string().trim().min(2).max(100),
  description: z.string().trim().min(20).max(2000),
  durationMinutes: z.number().int().min(10).max(480),
  priceIdr: z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
});

const updateListingSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  area: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().min(20).max(2000).optional(),
  durationMinutes: z.number().int().min(10).max(480).optional(),
  priceIdr: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  status: z.enum(['active', 'paused', 'archived']).optional()
}).refine((value) => Object.keys(value).length > 0, { message: 'Minimal satu field perlu diubah.' });

const availabilitySchema = z.object({
  startsAt: z.array(z.string().datetime({ offset: true })).min(1).max(40)
});

const staffSchema = z.object({
  memberPrincipalId: z.string().trim().min(4).max(200),
  role: z.enum(['owner', 'staff'])
});

function environmentXenditConfiguration(): XenditConfiguration {
  const minimum = Number(process.env.JADWALIN_XENDIT_MIN_BOOKING_IDR);
  return {
    secretKey: process.env.JADWALIN_XENDIT_SECRET_KEY,
    splitRuleId: process.env.JADWALIN_XENDIT_SPLIT_RULE_ID,
    platformAccountId: process.env.JADWALIN_XENDIT_PLATFORM_ACCOUNT_ID,
    webhookToken: process.env.JADWALIN_XENDIT_PAYMENT_WEBHOOK_TOKEN,
    splitWebhookToken: process.env.JADWALIN_XENDIT_SPLIT_WEBHOOK_TOKEN,
    minimumBookingIdr: Number.isSafeInteger(minimum) && minimum > 0 ? minimum : undefined,
    publicOrigin: process.env.JADWALIN_PUBLIC_ORIGIN
  };
}

function requestPrincipal(req: RequestLike) {
  return readStaticWebAppPrincipal(req.headers.get('x-ms-client-principal'));
}

function normalizeIndonesianPhone(phone: string) {
  const compact = phone.replace(/[\s()-]/g, '');
  if (compact.startsWith('+')) return compact;
  if (compact.startsWith('0')) return `+62${compact.slice(1)}`;
  if (compact.startsWith('62')) return `+${compact}`;
  return `+62${compact}`;
}

function parseJsonText(rawBody: string): unknown {
  try { return JSON.parse(rawBody) as unknown; } catch { return undefined; }
}

const defaultRateLimiter = new SlidingWindowRateLimiter();

export function createApiHandlers(repositoryFactory: RepositoryFactory = getRepository, dependencies: ApiDependencies = {}) {
  const xenditConfiguration = dependencies.xenditConfiguration ?? environmentXenditConfiguration();
  const createSession = dependencies.createSession ?? createXenditSession;
  const rateLimiter = dependencies.rateLimiter ?? defaultRateLimiter;

  function enforceRateLimit(bucket: keyof typeof RATE_LIMITS, req: RequestLike): HttpResponseInit | undefined {
    const ip = clientIpFromHeaders(req.headers);
    const result = rateLimiter.check(`${bucket}:${ip}`, RATE_LIMITS[bucket]!);
    if (!result.allowed) {
      return json(
        { error: 'rate_limited', message: 'Terlalu banyak permintaan. Coba kembali beberapa saat lagi.' },
        429,
        { 'retry-after': String(result.retryAfterSeconds) }
      );
    }
    return undefined;
  }

  const simulatorAllowed = (environment: string | undefined, enabled: string | undefined, url: string) => {
    let localRequest = false;
    try {
      const hostname = new URL(url).hostname;
      localRequest = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
    } catch { /* Invalid request URL cannot activate the simulator. */ }
    return (environment === 'development' || environment === 'test')
      && enabled === 'true'
      && localRequest
      && !process.env.WEBSITE_INSTANCE_ID
      && !process.env.WEBSITE_SITE_NAME
      && !process.env.WEBSITE_HOSTNAME
      && !process.env.IDENTITY_ENDPOINT
      && !process.env.MSI_ENDPOINT;
  };

  return {
    health: async () => {
      try {
        await repositoryFactory().healthCheck();
        return json({ status: 'ok', service: 'jadwalin-api', database: 'connected' });
      } catch (error) {
        return databaseError(error);
      }
    },

    discovery: async (req: RequestLike) => {
      const parsed = discoverySchema.safeParse({
        city: req.query.get('city') ?? 'Jakarta',
        category: req.query.get('category') ?? undefined,
        area: req.query.get('area') ?? undefined,
        q: req.query.get('q') ?? undefined,
        id: req.query.get('id') ?? undefined,
        minPrice: req.query.get('minPrice') ?? undefined,
        maxPrice: req.query.get('maxPrice') ?? undefined,
        sort: req.query.get('sort') ?? undefined,
        page: req.query.get('page') ?? undefined,
        limit: req.query.get('limit') ?? undefined
      });
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Filter pencarian tidak valid.' }, 400);
      if (parsed.data.minPrice !== undefined && parsed.data.maxPrice !== undefined && parsed.data.minPrice > parsed.data.maxPrice) {
        return json({ error: 'invalid_request', message: 'Harga minimum tidak boleh lebih besar dari harga maksimum.' }, 400);
      }
      try {
        const repository = repositoryFactory();
        const page = parsed.data.page ?? 1;
        const limit = parsed.data.limit ?? 24;
        const [items, meta, fallbackCategories] = await Promise.all([
          repository.discover(parsed.data),
          repository.discoverMeta ? repository.discoverMeta(parsed.data) : Promise.resolve(undefined),
          !repository.discoverMeta && repository.listCategories
            ? repository.listCategories(parsed.data.city)
            : Promise.resolve<string[] | undefined>(undefined)
        ]);
        const categories = meta?.categories ?? fallbackCategories ?? Array.from(new Set(items.map((item) => item.category))).sort();
        const areas = meta?.areas ?? Array.from(new Set(items.map((item) => item.area))).sort();
        const total = meta?.total ?? items.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        return json({
          city: parsed.data.city,
          items,
          total,
          page,
          totalPages,
          categories,
          areas,
          demo: items.some((item) => item.demo),
          message: items.some((item) => item.demo) ? 'Sebagian hasil adalah konten demonstrasi.' : undefined
        });
      } catch (error) {
        return databaseError(error);
      }
    },

    availability: async (req: RequestLike) => {
      const listingId = uuid.safeParse(req.params.listingId);
      if (!listingId.success) return json({ error: 'invalid_request', message: 'ID layanan tidak valid.' }, 400);
      const fromInput = req.query.get('from');
      const toInput = req.query.get('to');
      const from = fromInput ? new Date(fromInput) : new Date();
      const to = toInput ? new Date(toInput) : new Date(from.getTime() + 14 * 24 * 60 * 60 * 1000);
      if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from || to.getTime() - from.getTime() > 31 * 86400000) {
        return json({ error: 'invalid_request', message: 'Rentang tanggal tidak valid (maksimal 31 hari).' }, 400);
      }
      try {
        return json({ listingId: listingId.data, items: await repositoryFactory().availability(listingId.data, from, to), timeZone: 'Asia/Jakarta' });
      } catch (error) {
        return databaseError(error);
      }
    },

    listingReviews: async (req: RequestLike) => {
      const listingId = uuid.safeParse(req.params.listingId);
      if (!listingId.success) return json({ error: 'invalid_request', message: 'ID layanan tidak valid.' }, 400);
      try {
        const repository = repositoryFactory();
        const items = repository.listReviews ? await repository.listReviews(listingId.data) : [];
        return json({ listingId: listingId.data, items });
      } catch (error) {
        return databaseError(error);
      }
    },

    createReview: async (req: RequestLike) => {
      const limited = enforceRateLimit('review', req);
      if (limited) return limited;
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request', message: 'Isi permintaan bukan JSON yang valid.' }, 400); }
      const parsed = reviewSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Isi ulasan belum lengkap atau rating harus 1 sampai 5.' }, 400);
      try {
        const repository = repositoryFactory();
        if (!repository.createReview) return json({ error: 'not_supported' }, 501);
        const review = await repository.createReview(parsed.data);
        return review ? json({ review }, 201) : json({ error: 'booking_not_found', message: 'Booking tidak ditemukan.' }, 404);
      } catch (error) {
        if (error instanceof Error && error.message === 'review_verification_failed') {
          return json({ error: 'review_verification_failed', message: 'Email tidak cocok dengan data booking ini.' }, 403);
        }
        if (error instanceof Error && error.message === 'review_not_eligible') {
          return json({ error: 'review_not_eligible', message: 'Ulasan hanya dapat dikirim untuk booking yang sudah terkonfirmasi atau selesai.' }, 409);
        }
        if (error instanceof Error && error.message === 'review_already_exists') {
          return json({ error: 'review_already_exists', message: 'Ulasan untuk booking ini sudah pernah dikirim.' }, 409);
        }
        return databaseError(error);
      }
    },

    lookupBooking: async (req: RequestLike) => {
      const limited = enforceRateLimit('lookup', req);
      if (limited) return limited;
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request', message: 'Isi permintaan bukan JSON yang valid.' }, 400); }
      const parsed = lookupSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Kode booking dan email pemesan wajib diisi dengan valid.' }, 400);
      try {
        const repository = repositoryFactory();
        if (!repository.lookupBooking) return json({ error: 'not_supported' }, 501);
        const receipt = await repository.lookupBooking(parsed.data.bookingCodeOrId, parsed.data.customerEmail);
        return receipt ? json({ receipt }) : json({ error: 'booking_not_found', message: 'Booking tidak ditemukan.' }, 404);
      } catch (error) {
        if (error instanceof Error && error.message === 'booking_verification_failed') {
          return json({ error: 'booking_verification_failed', message: 'Email tidak cocok dengan data booking ini.' }, 403);
        }
        return databaseError(error);
      }
    },

    hold: async (req: RequestLike, context?: InvocationContext) => {
      const limited = enforceRateLimit('hold', req);
      if (limited) return limited;
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request', message: 'Isi permintaan bukan JSON yang valid.' }, 400); }
      const parsed = holdSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'listingId dan slotId harus berupa UUID yang valid.' }, 400);
      try {
        const hold = await repositoryFactory().createHold(parsed.data.listingId, parsed.data.slotId);
        context?.log('A slot hold was created.');
        return json({ holdId: hold.id, expiresAt: hold.expiresAt, tenantId: hold.tenantId, status: 'held' }, 201);
      } catch (error) {
        if (error instanceof Error && error.message === 'slot_unavailable') {
          return json({ error: 'slot_unavailable', message: 'Waktu ini sudah dipesan atau tidak tersedia.' }, 409);
        }
        return databaseError(error);
      }
    },

    checkout: async (req: RequestLike, context?: InvocationContext) => {
      const limited = enforceRateLimit('checkout', req);
      if (limited) return limited;
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request', message: 'Isi permintaan bukan JSON yang valid.' }, 400); }
      const parsed = checkoutSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Informasi booking dan kontak belum lengkap atau tidak valid.' }, 400);
      if (!isXenditConfigured(xenditConfiguration)) {
        return json({ error: 'payment_provider_not_configured', message: 'Checkout belum aktif. Konfigurasi XenPlatform, split, batas harga, dan webhook belum lengkap.' }, 503);
      }
      if (parsed.data.customerPhone.startsWith('+') && !parsed.data.customerPhone.startsWith('+62')) {
        return json({ error: 'invalid_phone', message: 'Nomor telepon harus menggunakan nomor Indonesia.' }, 400);
      }
      try {
        const repository = repositoryFactory();
        const intent = await repository.createCheckoutIntent({
          holdId: parsed.data.holdId,
          tenantId: parsed.data.tenantId,
          commissionIdr: PLATFORM_COMMISSION_IDR,
          minimumAmountIdr: xenditConfiguration.minimumBookingIdr!,
          customer: {
            name: parsed.data.customerName,
            email: parsed.data.customerEmail,
            phone: normalizeIndonesianPhone(parsed.data.customerPhone)
          }
        });
        if (intent.amountIdr < xenditConfiguration.minimumBookingIdr!) {
          return json({ error: 'booking_below_payment_minimum', message: 'Harga layanan belum memenuhi batas minimum pembayaran.' }, 409);
        }
        if (intent.checkoutUrl && intent.sessionId) {
          return json({ bookingId: intent.bookingId, bookingCode: intent.bookingCode, checkoutUrl: intent.checkoutUrl, status: 'pending_payment' });
        }
        const session = await createSession({
          bookingId: intent.bookingId,
          amountIdr: intent.amountIdr,
          merchantAccountId: intent.merchantAccountId,
          customer: intent.customer,
          serviceName: intent.serviceName
        }, xenditConfiguration);
        await repository.saveCheckoutSession(intent.tenantId, intent.bookingId, session.id, session.url);
        context?.log('Xendit checkout session created.');
        return json({ bookingId: intent.bookingId, bookingCode: intent.bookingCode, checkoutUrl: session.url, status: 'pending_payment' }, 201);
      } catch (error) {
        if (error instanceof Error && error.message === 'hold_expired_or_invalid') {
          return json({ error: 'hold_expired', message: 'Penahanan waktu tidak ditemukan atau sudah kedaluwarsa. Pilih waktu kembali.' }, 409);
        }
        if (error instanceof Error && error.message === 'merchant_payment_not_configured') {
          return json({ error: 'merchant_payment_not_configured', message: 'Pembayaran untuk penyedia ini belum tersedia.' }, 503);
        }
        if (error instanceof Error && error.message === 'booking_below_payment_minimum') {
          return json({ error: 'booking_below_payment_minimum', message: 'Harga layanan belum memenuhi batas minimum pembayaran.' }, 409);
        }
        if (error instanceof Error && error.message.startsWith('xendit_session_failed_')) {
          context?.error('Xendit declined checkout session creation.');
          return json({ error: 'payment_initialization_failed', message: 'Sesi pembayaran belum dapat dibuat. Silakan coba kembali.' }, 502);
        }
        if (error instanceof Error && error.message === 'xendit_not_configured') {
          return json({ error: 'payment_provider_not_configured', message: 'Konfigurasi checkout belum lengkap.' }, 503);
        }
        if (error instanceof Error && error.message === 'invalid_public_origin') {
          return json({ error: 'payment_configuration_invalid', message: 'Alamat publik checkout harus HTTPS dan valid.' }, 503);
        }
        if (error instanceof Error && error.message.startsWith('xendit_')) {
          context?.error('Xendit checkout session request failed.');
          return json({ error: 'payment_initialization_failed', message: 'Sesi pembayaran belum dapat dibuat. Silakan coba kembali.' }, 502);
        }
        return databaseError(error);
      }
    },

    checkoutStatus: async (req: RequestLike) => {
      const bookingId = uuid.safeParse(req.query.get('bookingId'));
      if (!bookingId.success) return json({ error: 'invalid_request', message: 'ID booking tidak valid.' }, 400);
      try {
        const status = await repositoryFactory().getCheckoutStatus(bookingId.data);
        if (!status) return json({ error: 'booking_not_found', message: 'Status booking tidak ditemukan.' }, 404);
        return json(status);
      } catch (error) {
        return databaseError(error);
      }
    },

    paymentSimulator: async (environment = process.env.NODE_ENV, enabled = process.env.JADWALIN_ALLOW_PAYMENT_SIMULATOR, req?: RequestLike) => {
      if (!req || !simulatorAllowed(environment, enabled, req.url)) {
        return json({ error: 'simulator_disabled', message: 'Simulasi pembayaran hanya tersedia untuk pengembangan/pengujian.' }, 403);
      }
      return json({
        status: 'pending',
        warning: 'SIMULATOR PEMBAYARAN PENGEMBANGAN: TIDAK ADA PEMBAYARAN NYATA',
        realPayment: false
      });
    },

    paymentWebhook: async (req: RequestLike, context?: InvocationContext) => {
      if (!webhookTokenMatches(xenditConfiguration.webhookToken, req.headers.get('x-callback-token'))) {
        return json({ error: 'invalid_webhook_authentication' }, 401);
      }
      const rawBody = await req.text();
      const parsed = paymentWebhookSchema.safeParse(parseJsonText(rawBody));
      if (!parsed.success) return json({ error: 'invalid_webhook_payload' }, 400);
      if (parsed.data.event === 'payment.authorization') return json({ status: 'ignored_authorization' });
      if (parsed.data.data.status !== (parsed.data.event === 'payment.capture' ? 'SUCCEEDED' : 'FAILED')) {
        return json({ error: 'invalid_webhook_status' }, 400);
      }
      try {
        const result = await repositoryFactory().recordPaymentWebhook({
          referenceId: parsed.data.data.reference_id,
          paymentId: parsed.data.data.payment_id,
          businessId: parsed.data.business_id,
          amountIdr: parsed.data.data.request_amount,
          success: parsed.data.event === 'payment.capture'
        });
        if (result === 'not_found') context?.log('Received an authenticated Xendit webhook for an unknown booking.');
        return json({ status: result });
      } catch (error) {
        if (error instanceof Error && error.message === 'payment_webhook_mismatch') {
          context?.error('Authenticated Xendit webhook did not match the stored payment attempt.');
          return json({ error: 'payment_webhook_mismatch' }, 409);
        }
        return databaseError(error);
      }
    },

    splitWebhook: async (req: RequestLike, context?: InvocationContext) => {
      if (!webhookTokenMatches(xenditConfiguration.splitWebhookToken, req.headers.get('x-callback-token'))) {
        return json({ error: 'invalid_webhook_authentication' }, 401);
      }
      const rawBody = await req.text();
      const parsed = splitWebhookSchema.safeParse(parseJsonText(rawBody));
      if (!parsed.success) return json({ error: 'invalid_webhook_payload' }, 400);
      if (
        parsed.data.data.split_rule_id !== xenditConfiguration.splitRuleId
        || parsed.data.data.destination_account_id !== xenditConfiguration.platformAccountId
      ) return json({ error: 'split_webhook_configuration_mismatch' }, 409);
      try {
        const result = await repositoryFactory().recordSplitWebhook({
          referenceId: parsed.data.data.payment_reference_id,
          splitId: parsed.data.data.id,
          businessId: parsed.data.business_id,
          sourceAccountId: parsed.data.data.source_account_id,
          destinationAccountId: parsed.data.data.destination_account_id,
          splitRuleId: parsed.data.data.split_rule_id,
          status: parsed.data.data.status,
          payload: parsed.data
        });
        if (result === 'not_found') context?.log('Received an authenticated Xendit split webhook for an unknown booking.');
        return json({ status: result });
      } catch (error) {
        if (error instanceof Error && error.message === 'split_webhook_source_mismatch') {
          context?.error('Authenticated Xendit split webhook did not match the stored merchant account.');
          return json({ error: 'split_webhook_mismatch' }, 409);
        }
        return databaseError(error);
      }
    },

    tenantMemberships: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      try {
        return json({ items: await repositoryFactory().listTenantMemberships(principal.id) });
      } catch (error) {
        return databaseError(error);
      }
    },

    tenantBookings: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      if (!tenantId.success) return json({ error: 'invalid_request', message: 'ID tenant tidak valid.' }, 400);
      const status = req.query.get('status') ?? undefined;
      const q = req.query.get('q')?.trim() || undefined;
      const fromInput = req.query.get('from');
      const toInput = req.query.get('to');
      const from = fromInput ? new Date(fromInput) : undefined;
      const to = toInput ? new Date(toInput) : undefined;
      if ((from && !Number.isFinite(from.getTime())) || (to && !Number.isFinite(to.getTime()))) {
        return json({ error: 'invalid_request', message: 'Format tanggal filter tidak valid.' }, 400);
      }
      try {
        return json({ items: await repositoryFactory().getTenantBookings(principal.id, tenantId.data, { status, q, from, to }) });
      } catch (error) {
        if (error instanceof Error && error.message === 'tenant_membership_required') return json({ error: 'forbidden' }, 403);
        return databaseError(error);
      }
    },

    updateTenantBookingStatus: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      const bookingId = uuid.safeParse(req.params.bookingId);
      if (!tenantId.success || !bookingId.success) return json({ error: 'invalid_request', message: 'ID tenant atau booking tidak valid.' }, 400);
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request' }, 400); }
      const parsed = z.object({ status: z.enum(['completed', 'no_show']) }).safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Status booking hanya boleh completed atau no_show.' }, 400);
      try {
        const repository = repositoryFactory();
        if (!repository.updateTenantBookingStatus) return json({ error: 'not_supported' }, 501);
        const updated = await repository.updateTenantBookingStatus({
          principalId: principal.id, tenantId: tenantId.data, bookingId: bookingId.data, status: parsed.data.status
        });
        return updated ? json({ status: parsed.data.status }) : json({ error: 'booking_not_modifiable', message: 'Hanya booking terkonfirmasi yang dapat diperbarui.' }, 409);
      } catch (error) {
        if (error instanceof Error && error.message === 'tenant_membership_required') return json({ error: 'forbidden' }, 403);
        return databaseError(error);
      }
    },

    tenantLedger: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      if (!tenantId.success) return json({ error: 'invalid_request', message: 'ID tenant tidak valid.' }, 400);
      try {
        const repository = repositoryFactory();
        if (!repository.getTenantLedger) return json({ error: 'not_supported' }, 501);
        return json({ ledger: await repository.getTenantLedger(principal.id, tenantId.data) });
      } catch (error) {
        if (error instanceof Error && error.message === 'tenant_membership_required') return json({ error: 'forbidden' }, 403);
        return databaseError(error);
      }
    },

    tenantListings: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      if (!tenantId.success) return json({ error: 'invalid_request', message: 'ID tenant tidak valid.' }, 400);
      try {
        return json({ items: await repositoryFactory().getTenantListings(principal.id, tenantId.data) });
      } catch (error) {
        if (error instanceof Error && error.message === 'tenant_membership_required') return json({ error: 'forbidden' }, 403);
        return databaseError(error);
      }
    },

    createTenantListing: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      if (!tenantId.success) return json({ error: 'invalid_request', message: 'ID tenant tidak valid.' }, 400);
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request', message: 'Isi permintaan bukan JSON yang valid.' }, 400); }
      const parsed = tenantListingSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Informasi layanan belum lengkap atau tidak valid.' }, 400);
      try {
        const listing = await repositoryFactory().createTenantListing({
          principalId: principal.id, tenantId: tenantId.data, ...parsed.data
        });
        return json({ listing }, 201);
      } catch (error) {
        if (error instanceof Error && (error.message === 'tenant_membership_required' || error.message === 'tenant_owner_required')) {
          return json({ error: 'forbidden', message: 'Hanya pemilik usaha yang dapat menerbitkan layanan baru.' }, 403);
        }
        if (error instanceof Error && error.message === 'tenant_not_active') return json({ error: 'tenant_not_active' }, 409);
        return databaseError(error);
      }
    },

    updateTenantListing: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      const listingId = uuid.safeParse(req.params.listingId);
      if (!tenantId.success || !listingId.success) return json({ error: 'invalid_request', message: 'ID tenant atau layanan tidak valid.' }, 400);
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request' }, 400); }
      const parsed = updateListingSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Perubahan layanan tidak valid.' }, 400);
      try {
        const repository = repositoryFactory();
        if (!repository.updateTenantListing) return json({ error: 'not_supported' }, 501);
        const listing = await repository.updateTenantListing({
          principalId: principal.id, tenantId: tenantId.data, listingId: listingId.data, ...parsed.data
        });
        return listing ? json({ listing }) : json({ error: 'listing_not_found' }, 404);
      } catch (error) {
        if (error instanceof Error && (error.message === 'tenant_membership_required' || error.message === 'tenant_owner_required')) {
          return json({ error: 'forbidden', message: 'Hanya pemilik usaha yang dapat mengubah layanan.' }, 403);
        }
        return databaseError(error);
      }
    },

    addTenantAvailability: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      const listingId = uuid.safeParse(req.params.listingId);
      if (!tenantId.success || !listingId.success) return json({ error: 'invalid_request', message: 'ID tenant atau layanan tidak valid.' }, 400);
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request', message: 'Isi permintaan bukan JSON yang valid.' }, 400); }
      const parsed = availabilitySchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Tambahkan 1 sampai 40 waktu mulai yang valid beserta zona waktunya.' }, 400);
      const startsAt = parsed.data.startsAt.map((value) => new Date(value));
      const now = Date.now();
      if (startsAt.some((value) => value.getTime() <= now || value.getTime() > now + 60 * 86400000)) {
        return json({ error: 'schedule_start_invalid', message: 'Jadwal harus berada dalam 60 hari ke depan.' }, 400);
      }
      try {
        const items = await repositoryFactory().addTenantAvailability({
          principalId: principal.id, tenantId: tenantId.data, listingId: listingId.data, startsAt
        });
        return json({ items }, 201);
      } catch (error) {
        if (error instanceof Error && error.message === 'tenant_membership_required') return json({ error: 'forbidden' }, 403);
        if (error instanceof Error && error.message === 'listing_not_found') return json({ error: 'listing_not_found' }, 404);
        if (error instanceof Error && error.message === 'schedule_slot_conflict') {
          return json({ error: 'schedule_slot_conflict', message: 'Waktu ini bertabrakan dengan jadwal lain.' }, 409);
        }
        if (error instanceof Error && error.message === 'schedule_start_invalid') {
          return json({ error: 'schedule_start_invalid', message: 'Jadwal harus berada dalam 60 hari ke depan.' }, 400);
        }
        return databaseError(error);
      }
    },

    deleteTenantAvailability: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      const listingId = uuid.safeParse(req.params.listingId);
      const slotId = uuid.safeParse(req.params.slotId);
      if (!tenantId.success || !listingId.success || !slotId.success) {
        return json({ error: 'invalid_request', message: 'ID tenant, layanan, atau slot tidak valid.' }, 400);
      }
      try {
        const repository = repositoryFactory();
        if (!repository.deleteTenantAvailability) return json({ error: 'not_supported' }, 501);
        const deleted = await repository.deleteTenantAvailability({
          principalId: principal.id, tenantId: tenantId.data, listingId: listingId.data, slotId: slotId.data
        });
        return deleted ? json({ deleted: true }) : json({ error: 'slot_not_found' }, 404);
      } catch (error) {
        if (error instanceof Error && error.message === 'tenant_membership_required') return json({ error: 'forbidden' }, 403);
        if (error instanceof Error && error.message === 'slot_already_booked') {
          return json({ error: 'slot_already_booked', message: 'Slot yang sudah ditahan atau dipesan tidak dapat dihapus.' }, 409);
        }
        return databaseError(error);
      }
    },

    tenantStaff: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      if (!tenantId.success) return json({ error: 'invalid_request', message: 'ID tenant tidak valid.' }, 400);
      try {
        const repository = repositoryFactory();
        if (!repository.listTenantStaff) return json({ error: 'not_supported' }, 501);
        return json({ items: await repository.listTenantStaff(principal.id, tenantId.data) });
      } catch (error) {
        if (error instanceof Error && (error.message === 'tenant_membership_required' || error.message === 'tenant_owner_required')) {
          return json({ error: 'forbidden' }, 403);
        }
        return databaseError(error);
      }
    },

    addTenantStaff: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      if (!tenantId.success) return json({ error: 'invalid_request', message: 'ID tenant tidak valid.' }, 400);
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request' }, 400); }
      const parsed = staffSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Principal ID dan peran tidak valid.' }, 400);
      try {
        const repository = repositoryFactory();
        if (!repository.addTenantStaff) return json({ error: 'not_supported' }, 501);
        const member = await repository.addTenantStaff({ principalId: principal.id, tenantId: tenantId.data, ...parsed.data });
        return json({ member }, 201);
      } catch (error) {
        if (error instanceof Error && (error.message === 'tenant_membership_required' || error.message === 'tenant_owner_required')) {
          return json({ error: 'forbidden' }, 403);
        }
        return databaseError(error);
      }
    },

    removeTenantStaff: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      const tenantId = uuid.safeParse(req.params.tenantId);
      const memberPrincipalId = req.query.get('principalId')?.trim();
      if (!tenantId.success || !memberPrincipalId) return json({ error: 'invalid_request', message: 'ID tenant atau anggota tidak valid.' }, 400);
      try {
        const repository = repositoryFactory();
        if (!repository.removeTenantStaff) return json({ error: 'not_supported' }, 501);
        const removed = await repository.removeTenantStaff({
          principalId: principal.id, tenantId: tenantId.data, memberPrincipalId
        });
        return removed ? json({ removed: true }) : json({ error: 'member_not_found' }, 404);
      } catch (error) {
        if (error instanceof Error && (error.message === 'tenant_membership_required' || error.message === 'tenant_owner_required')) {
          return json({ error: 'forbidden' }, 403);
        }
        if (error instanceof Error && error.message === 'last_owner_required') {
          return json({ error: 'last_owner_required', message: 'Minimal satu pemilik usaha harus tetap terdaftar.' }, 409);
        }
        return databaseError(error);
      }
    },

    createBusinessApplication: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request', message: 'Isi permintaan bukan JSON yang valid.' }, 400); }
      const parsed = applicationSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'Informasi usaha belum lengkap atau tidak valid.' }, 400);
      if (!principal.email.includes('@') || principal.email.toLowerCase() !== parsed.data.contactEmail.toLowerCase()) {
        return json({ error: 'verified_email_mismatch', message: 'Gunakan email terverifikasi yang digunakan untuk login.' }, 400);
      }
      try {
        const application = await repositoryFactory().createBusinessApplication({
          principalId: principal.id,
          ...parsed.data,
          contactPhone: normalizeIndonesianPhone(parsed.data.contactPhone)
        });
        return json({ application }, 201);
      } catch (error) {
        if (error instanceof Error && error.message.includes('business_applications_one_pending_per_principal')) {
          return json({ error: 'application_pending', message: 'Pengajuan usaha Anda sedang menunggu review.' }, 409);
        }
        return databaseError(error);
      }
    },

    ownBusinessApplication: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !principal.roles.includes('authenticated')) return json({ error: 'authentication_required' }, 401);
      try {
        return json({ application: await repositoryFactory().getOwnBusinessApplication(principal.id) ?? null });
      } catch (error) {
        return databaseError(error);
      }
    },

    adminOverview: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!hasRole(principal, 'administrator')) return json({ error: 'forbidden' }, 403);
      try {
        const repository = repositoryFactory();
        if (!repository.getAdminOverview) return json({ error: 'not_supported' }, 501);
        return json({ overview: await repository.getAdminOverview() });
      } catch (error) {
        return databaseError(error);
      }
    },

    adminTenants: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !hasRole(principal, 'administrator')) return json({ error: 'forbidden' }, 403);
      if (req.params.tenantId) {
        const tenantId = uuid.safeParse(req.params.tenantId);
        if (!tenantId.success) return json({ error: 'invalid_request', message: 'ID tenant tidak valid.' }, 400);
        let body: unknown;
        try { body = await req.json(); } catch { return json({ error: 'invalid_request' }, 400); }
        const parsed = z.object({
          status: z.enum(['active', 'suspended']),
          reason: z.string().trim().max(500).optional()
        }).safeParse(body);
        if (!parsed.success || (parsed.data.status === 'suspended' && (!parsed.data.reason || parsed.data.reason.length < 5))) {
          return json({ error: 'invalid_request', message: 'Status tidak valid atau alasan penangguhan minimal 5 karakter.' }, 400);
        }
        try {
          const repository = repositoryFactory();
          if (!repository.updateAdminTenantStatus) return json({ error: 'not_supported' }, 501);
          const tenant = await repository.updateAdminTenantStatus({
            tenantId: tenantId.data, adminId: principal.id, status: parsed.data.status, reason: parsed.data.reason
          });
          return tenant ? json({ tenant }) : json({ error: 'tenant_not_found' }, 404);
        } catch (error) {
          return databaseError(error);
        }
      }
      try {
        const repository = repositoryFactory();
        if (!repository.listAdminTenants) return json({ error: 'not_supported' }, 501);
        return json({ items: await repository.listAdminTenants() });
      } catch (error) {
        return databaseError(error);
      }
    },

    adminOutbox: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!hasRole(principal, 'administrator')) return json({ error: 'forbidden' }, 403);
      if (req.params.outboxId) {
        const outboxId = uuid.safeParse(req.params.outboxId);
        if (!outboxId.success) return json({ error: 'invalid_request', message: 'ID outbox tidak valid.' }, 400);
        try {
          const repository = repositoryFactory();
          if (!repository.requeueOutboxItem) return json({ error: 'not_supported' }, 501);
          const ok = await repository.requeueOutboxItem(outboxId.data);
          return ok ? json({ status: 'requeued' }) : json({ error: 'outbox_not_requeueable' }, 404);
        } catch (error) {
          return databaseError(error);
        }
      }
      try {
        const repository = repositoryFactory();
        if (!repository.listAdminOutbox) return json({ error: 'not_supported' }, 501);
        return json({ items: await repository.listAdminOutbox() });
      } catch (error) {
        return databaseError(error);
      }
    },

    adminApplications: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!hasRole(principal, 'administrator')) return json({ error: 'forbidden' }, 403);
      if (req.params.applicationId) {
        const applicationId = uuid.safeParse(req.params.applicationId);
        if (!applicationId.success) return json({ error: 'invalid_request', message: 'ID pengajuan tidak valid.' }, 400);
        let body: unknown;
        try { body = await req.json(); } catch { return json({ error: 'invalid_request' }, 400); }
        const parsed = z.object({
          decision: z.enum(['approved', 'rejected']),
          xenditAccountId: z.string().trim().min(8).max(100).optional(),
          notes: z.string().trim().max(1000).optional()
        }).safeParse(body);
        if (!parsed.success || (parsed.data.decision === 'approved' && !parsed.data.xenditAccountId)) {
          return json({ error: 'invalid_request', message: 'Keputusan, catatan, atau ID merchant Xendit tidak valid.' }, 400);
        }
        try {
          const application = await repositoryFactory().reviewBusinessApplication({
            id: applicationId.data,
            adminId: principal!.id,
            ...parsed.data
          });
          return application ? json({ application }) : json({ error: 'application_not_found' }, 404);
        } catch (error) {
          if (error instanceof Error && error.message === 'merchant_account_required') return json({ error: 'merchant_account_required' }, 400);
          return databaseError(error);
        }
      }
      const statusParam = req.query.get('status');
      const statusFilter = statusParam === 'all' || statusParam === 'approved' || statusParam === 'rejected' || statusParam === 'pending_review'
        ? statusParam
        : 'pending_review';
      try {
        return json({ items: await repositoryFactory().listBusinessApplications(statusFilter) });
      } catch (error) {
        return databaseError(error);
      }
    },

    createRefundRequest: async (req: RequestLike) => {
      const limited = enforceRateLimit('refund', req);
      if (limited) return limited;
      let body: unknown;
      try { body = await req.json(); } catch { return json({ error: 'invalid_request' }, 400); }
      const parsed = z.object({
        bookingId: uuid,
        customerEmail: z.string().trim().email().max(254),
        reason: z.string().trim().min(5).max(1000)
      }).safeParse(body);
      if (!parsed.success) return json({ error: 'invalid_request', message: 'ID booking, email pemesan, atau alasan refund tidak valid.' }, 400);
      try {
        const refund = await repositoryFactory().createRefundRequest(parsed.data.bookingId, parsed.data.reason, parsed.data.customerEmail);
        return refund ? json({ refund }, 201) : json({ error: 'booking_not_found' }, 404);
      } catch (error) {
        if (error instanceof Error && error.message === 'refund_verification_failed') {
          return json({ error: 'refund_verification_failed', message: 'Email tidak cocok dengan data booking ini.' }, 403);
        }
        if (error instanceof Error && error.message === 'refund_not_available') {
          return json({ error: 'refund_not_available', message: 'Booking ini belum memenuhi syarat untuk pengajuan refund.' }, 409);
        }
        return databaseError(error);
      }
    },

    adminRefunds: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!hasRole(principal, 'administrator')) return json({ error: 'forbidden' }, 403);
      if (req.params.refundId) {
        const refundId = uuid.safeParse(req.params.refundId);
        if (!refundId.success) return json({ error: 'invalid_request', message: 'ID permintaan refund tidak valid.' }, 400);
        let body: unknown;
        try { body = await req.json(); } catch { return json({ error: 'invalid_request' }, 400); }
        const parsed = z.object({
          decision: z.enum(['refunded', 'rejected']),
          notes: z.string().trim().min(10).max(1000)
        }).safeParse(body);
        if (!parsed.success) return json({ error: 'invalid_request', message: 'Keputusan dan catatan review wajib diisi.' }, 400);
        if (parsed.data.decision === 'refunded' && !/refund|xendit|split|rekonsiliasi/i.test(parsed.data.notes)) {
          return json({ error: 'manual_confirmation_required', message: 'Catatan harus mengonfirmasi refund dan rekonsiliasi manual di Xendit.' }, 400);
        }
        try {
          const resolved = await repositoryFactory().resolveRefundRequest({
            id: refundId.data, adminId: principal!.id, ...parsed.data
          });
          return resolved ? json({ status: parsed.data.decision }) : json({ error: 'refund_request_not_found' }, 404);
        } catch (error) {
          return databaseError(error);
        }
      }
      const statusParam = req.query.get('status');
      const statusFilter = statusParam === 'all' || statusParam === 'resolved' || statusParam === 'open' ? statusParam : 'open';
      try {
        return json({ items: await repositoryFactory().listRefundRequests(statusFilter) });
      } catch (error) {
        return databaseError(error);
      }
    },

    adminReconciliations: async (req: RequestLike) => {
      const principal = requestPrincipal(req);
      if (!principal || !hasRole(principal, 'administrator')) return json({ error: 'forbidden' }, 403);
      if (req.params.paymentAttemptId) {
        const paymentAttemptId = uuid.safeParse(req.params.paymentAttemptId);
        if (!paymentAttemptId.success) return json({ error: 'invalid_request', message: 'ID pembayaran tidak valid.' }, 400);
        let body: unknown;
        try { body = await req.json(); } catch { return json({ error: 'invalid_request' }, 400); }
        const parsed = z.object({ notes: z.string().trim().min(10).max(1000) }).safeParse(body);
        if (!parsed.success || !/xendit|transfer|rekonsiliasi/i.test(parsed.data.notes)) {
          return json({ error: 'manual_confirmation_required', message: 'Catatan wajib mengonfirmasi rekonsiliasi manual Xendit.' }, 400);
        }
        try {
          const resolved = await repositoryFactory().resolvePaymentReconciliation({
            paymentAttemptId: paymentAttemptId.data, adminId: principal.id, notes: parsed.data.notes
          });
          return resolved ? json({ status: 'resolved' }) : json({ error: 'reconciliation_not_found' }, 404);
        } catch (error) {
          return databaseError(error);
        }
      }
      try {
        return json({ items: await repositoryFactory().listPaymentReconciliations() });
      } catch (error) {
        return databaseError(error);
      }
    }
  };
}

const handlers = createApiHandlers();
app.http('health', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/health', handler: handlers.health });
app.http('discovery', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/discovery', handler: handlers.discovery });
app.http('availability', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/listings/{listingId}/availability', handler: handlers.availability });
app.http('listingReviews', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/listings/{listingId}/reviews', handler: handlers.listingReviews });
app.http('createReview', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/reviews', handler: handlers.createReview });
app.http('lookupBooking', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/bookings/lookup', handler: handlers.lookupBooking });
app.http('hold', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/bookings/hold', handler: handlers.hold });
app.http('checkout', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/checkout', handler: handlers.checkout });
app.http('checkoutStatus', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/checkout/status', handler: handlers.checkoutStatus });
app.http('paymentSimulator', {
  methods: ['POST'], authLevel: 'anonymous', route: 'v1/payment/simulate',
  handler: async (req: HttpRequest) => handlers.paymentSimulator(process.env.NODE_ENV, process.env.JADWALIN_ALLOW_PAYMENT_SIMULATOR, req)
});
app.http('paymentWebhook', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/payment/webhook', handler: handlers.paymentWebhook });
app.http('splitWebhook', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/payment/split-webhook', handler: handlers.splitWebhook });
app.http('tenantMemberships', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/tenant/memberships', handler: handlers.tenantMemberships });
app.http('tenantBookings', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/bookings', handler: handlers.tenantBookings });
app.http('updateTenantBookingStatus', { methods: ['PATCH'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/bookings/{bookingId}/status', handler: handlers.updateTenantBookingStatus });
app.http('tenantLedger', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/ledger', handler: handlers.tenantLedger });
app.http('tenantListings', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/listings', handler: handlers.tenantListings });
app.http('createTenantListing', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/listings', handler: handlers.createTenantListing });
app.http('updateTenantListing', { methods: ['PATCH'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/listings/{listingId}', handler: handlers.updateTenantListing });
app.http('addTenantAvailability', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/listings/{listingId}/availability', handler: handlers.addTenantAvailability });
app.http('deleteTenantAvailability', { methods: ['DELETE'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/listings/{listingId}/availability/{slotId}', handler: handlers.deleteTenantAvailability });
app.http('tenantStaff', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/staff', handler: handlers.tenantStaff });
app.http('addTenantStaff', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/staff', handler: handlers.addTenantStaff });
app.http('removeTenantStaff', { methods: ['DELETE'], authLevel: 'anonymous', route: 'v1/tenant/{tenantId}/staff', handler: handlers.removeTenantStaff });
app.http('createBusinessApplication', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/business-applications', handler: handlers.createBusinessApplication });
app.http('ownBusinessApplication', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/business-applications/me', handler: handlers.ownBusinessApplication });
app.http('adminOverview', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/admin/overview', handler: handlers.adminOverview });
app.http('adminTenants', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/admin/tenants', handler: handlers.adminTenants });
app.http('updateAdminTenant', { methods: ['PATCH'], authLevel: 'anonymous', route: 'v1/admin/tenants/{tenantId}', handler: handlers.adminTenants });
app.http('adminOutbox', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/admin/outbox', handler: handlers.adminOutbox });
app.http('requeueAdminOutbox', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/admin/outbox/{outboxId}/requeue', handler: handlers.adminOutbox });
app.http('adminApplications', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/admin/business-applications', handler: handlers.adminApplications });
app.http('reviewBusinessApplication', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/admin/business-applications/{applicationId}', handler: handlers.adminApplications });
app.http('createRefundRequest', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/refunds', handler: handlers.createRefundRequest });
app.http('adminRefunds', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/admin/refunds', handler: handlers.adminRefunds });
app.http('resolveRefundRequest', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/admin/refunds/{refundId}', handler: handlers.adminRefunds });
app.http('adminReconciliations', { methods: ['GET'], authLevel: 'anonymous', route: 'v1/admin/reconciliations', handler: handlers.adminReconciliations });
app.http('resolvePaymentReconciliation', { methods: ['POST'], authLevel: 'anonymous', route: 'v1/admin/reconciliations/{paymentAttemptId}', handler: handlers.adminReconciliations });
