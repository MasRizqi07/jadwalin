import { describe, expect, it, vi } from 'vitest';
import { DisabledProductionAdapter, requirePaymentAdapter } from './domain/payment.js';
import { requireTenantMembership } from './domain/tenant.js';
import { hasRole, readStaticWebAppPrincipal } from './domain/identity.js';
import { createXenditSession, isXenditConfigured, webhookTokenMatches } from './domain/xendit.js';

describe('tenant and payment safety', () => {
  it('requires matching tenant and role', () => {
    expect(requireTenantMembership({ principalId: 'p', tenantId: 'a', role: 'owner' }, 'a')).toBe(true);
    expect(() => requireTenantMembership({ principalId: 'p', tenantId: 'a', role: 'owner' }, 'b')).toThrow('Forbidden');
  });
  it('production checkout fails closed', async () => {
    const adapter = new DisabledProductionAdapter();
    await expect(adapter.createCheckout(100000)).rejects.toThrow('Production payment disabled');
  });
  it('never selects a live adapter by environment alone', () => {
    expect(() => requirePaymentAdapter('production')).not.toThrow();
  });

  it('accepts only a well-formed Static Web Apps principal and derives roles from its claims', () => {
    const encoded = Buffer.from(JSON.stringify({
      identityProvider: 'entra-external-id', userId: 'external-123',
      userDetails: 'owner@example.test', userRoles: ['authenticated', 'administrator']
    })).toString('base64');
    const principal = readStaticWebAppPrincipal(encoded);
    expect(principal).toMatchObject({ id: 'entra-external-id:external-123', email: 'owner@example.test' });
    expect(hasRole(principal, 'administrator')).toBe(true);
    expect(hasRole(readStaticWebAppPrincipal('not-base64!'), 'administrator')).toBe(false);
    expect(readStaticWebAppPrincipal(Buffer.from('{"userId":"missing-provider"}').toString('base64'))).toBeUndefined();
  });

  it('requires complete XenPlatform routing configuration before checkout', () => {
    expect(isXenditConfigured({
      secretKey: 'secret', splitRuleId: 'split-rule', platformAccountId: 'platform',
      webhookToken: 'payment-token', splitWebhookToken: 'split-token',
      minimumBookingIdr: 25_000, publicOrigin: 'https://jadwalin.example'
    })).toBe(true);
    expect(isXenditConfigured({ secretKey: 'secret', minimumBookingIdr: 10_000 })).toBe(false);
  });

  it('verifies Xendit callback tokens and routes hosted sessions to the merchant sub-account', async () => {
    expect(webhookTokenMatches('callback-token', 'callback-token')).toBe(true);
    expect(webhookTokenMatches('callback-token', 'wrong-token')).toBe(false);
    const request = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      payment_session_id: 'ps-test', payment_link_url: 'https://xen.to/pay-test'
    }), { status: 201 }));
    const config = {
      secretKey: 'secret-test', splitRuleId: 'splitru-test', platformAccountId: 'platform-id',
      webhookToken: 'payment-token', splitWebhookToken: 'split-token',
      minimumBookingIdr: 25_000, publicOrigin: 'https://jadwalin.example'
    };
    const session = await createXenditSession({
      bookingId: 'booking-test', amountIdr: 100_000, merchantAccountId: 'merchant-id',
      customer: { name: 'Rani', email: 'rani@example.test', phone: '+628123456789' }, serviceName: 'Pangkas'
    }, config, request);
    expect(session).toEqual({ id: 'ps-test', url: 'https://xen.to/pay-test' });
    const init = request.mock.calls[0]?.[1];
    expect(init?.headers).toMatchObject({
      'for-user-id': 'merchant-id', 'with-split-rule': 'splitru-test', 'idempotency-key': 'booking-test'
    });
    const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(payload).toMatchObject({ reference_id: 'booking-test', session_type: 'PAY', mode: 'PAYMENT_LINK', amount: 100_000, currency: 'IDR' });
  });

  it('rejects a checkout URL outside Xendit-hosted domains', async () => {
    const request = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      payment_session_id: 'ps-test', payment_link_url: 'https://attacker.example/pay'
    }), { status: 201 }));
    await expect(createXenditSession({
      bookingId: 'booking-test', amountIdr: 100_000, merchantAccountId: 'merchant-id',
      customer: { name: 'Rani', email: 'rani@example.test', phone: '+628123456789' }, serviceName: 'Pangkas'
    }, {
      secretKey: 'secret-test', splitRuleId: 'splitru-test', platformAccountId: 'platform-id',
      webhookToken: 'payment-token', splitWebhookToken: 'split-token',
      minimumBookingIdr: 25_000, publicOrigin: 'https://jadwalin.example'
    }, request)).rejects.toThrow('xendit_invalid_checkout_url');
  });
});
