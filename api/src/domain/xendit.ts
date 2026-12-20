import { timingSafeEqual } from 'node:crypto';

export const PLATFORM_COMMISSION_IDR = 10_000;

export type CheckoutCustomer = {
  name: string;
  email: string;
  phone: string;
};

export type XenditConfiguration = {
  secretKey?: string;
  splitRuleId?: string;
  platformAccountId?: string;
  webhookToken?: string;
  splitWebhookToken?: string;
  minimumBookingIdr?: number;
  publicOrigin?: string;
};

export type XenditSession = { id: string; url: string };

export function webhookTokenMatches(expected: string | undefined, received: string | null | undefined): boolean {
  if (!expected || !received) return false;
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);
  return expectedBuffer.length === receivedBuffer.length && timingSafeEqual(expectedBuffer, receivedBuffer);
}

export function isXenditConfigured(config: XenditConfiguration): boolean {
  return Boolean(
    config.secretKey
    && config.splitRuleId
    && config.platformAccountId
    && config.webhookToken
    && config.splitWebhookToken
    && config.minimumBookingIdr
    && config.minimumBookingIdr > PLATFORM_COMMISSION_IDR
    && config.publicOrigin
  );
}

export async function createXenditSession(
  input: {
    bookingId: string;
    amountIdr: number;
    merchantAccountId: string;
    customer: CheckoutCustomer;
    serviceName: string;
  },
  config: XenditConfiguration,
  request: typeof fetch = fetch
): Promise<XenditSession> {
  if (!isXenditConfigured(config) || !config.secretKey || !config.splitRuleId || !config.publicOrigin) {
    throw new Error('xendit_not_configured');
  }
  if (input.amountIdr < config.minimumBookingIdr!) throw new Error('booking_below_payment_minimum');

  const origin = new URL(config.publicOrigin);
  if (origin.protocol !== 'https:' && origin.hostname !== 'localhost' && origin.hostname !== '127.0.0.1') {
    throw new Error('invalid_public_origin');
  }
  const returnUrl = new URL('/checkout', origin);
  returnUrl.searchParams.set('booking', input.bookingId);
  const apiKey = Buffer.from(`${config.secretKey}:`).toString('base64');
  let response: Response;
  try {
    response = await request('https://api.xendit.co/sessions', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        authorization: `Basic ${apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': input.bookingId,
        'for-user-id': input.merchantAccountId,
        'with-split-rule': config.splitRuleId
      },
      body: JSON.stringify({
        reference_id: input.bookingId,
        session_type: 'PAY',
        mode: 'PAYMENT_LINK',
        amount: input.amountIdr,
        currency: 'IDR',
        country: 'ID',
        locale: 'id',
        capture_method: 'AUTOMATIC',
        customer: {
          reference_id: `jadwalin${input.bookingId.replaceAll('-', '')}`,
          type: 'INDIVIDUAL',
          email: input.customer.email,
          mobile_number: input.customer.phone,
          individual_detail: { given_names: input.customer.name }
        },
        description: `Booking Jadwalin: ${input.serviceName}`.slice(0, 255),
        success_return_url: returnUrl.toString(),
        cancel_return_url: returnUrl.toString()
      })
    });
  } catch {
    throw new Error('xendit_network_error');
  }
  if (!response.ok) throw new Error(`xendit_session_failed_${response.status}`);

  let body: unknown;
  try { body = await response.json(); } catch { throw new Error('xendit_invalid_session_response'); }
  if (!body || typeof body !== 'object') throw new Error('xendit_invalid_session_response');
  const session = body as { payment_session_id?: unknown; payment_link_url?: unknown };
  if (typeof session.payment_session_id !== 'string' || typeof session.payment_link_url !== 'string') {
    throw new Error('xendit_invalid_session_response');
  }
  const checkoutUrl = new URL(session.payment_link_url);
  if (checkoutUrl.protocol !== 'https:' || !(checkoutUrl.hostname === 'xen.to' || checkoutUrl.hostname.endsWith('.xendit.co') || checkoutUrl.hostname === 'xendit.co')) {
    throw new Error('xendit_invalid_checkout_url');
  }
  return { id: session.payment_session_id, url: checkoutUrl.toString() };
}
