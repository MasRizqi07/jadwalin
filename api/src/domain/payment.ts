export type PaymentEnvironment = 'development' | 'test' | 'production';

export interface PaymentAdapter {
  createCheckout(amountIdr: number): Promise<{ status: 'pending'; url: string }>;
  verifyWebhook(rawBody: string, signature: string): Promise<boolean>;
  reconcilePayment(paymentId: string): Promise<'pending' | 'paid' | 'failed'>;
  refund(paymentId: string): Promise<'requested' | 'unsupported'>;
}

export class DisabledProductionAdapter implements PaymentAdapter {
  async createCheckout(_amountIdr: number): Promise<{ status: 'pending'; url: string }> {
    throw new Error('Production payment disabled: provider, merchant payout/commission rules, region/pricing, and credentials are not configured');
  }
  async verifyWebhook(_rawBody: string, _signature: string): Promise<boolean> { return false; }
  async reconcilePayment(_paymentId: string): Promise<'pending' | 'paid' | 'failed'> { return 'pending'; }
  async refund(_paymentId: string): Promise<'requested' | 'unsupported'> { return 'unsupported'; }
}

export function requirePaymentAdapter(env: PaymentEnvironment): PaymentAdapter {
  if (env === 'production') return new DisabledProductionAdapter();
  throw new Error('Development/test simulator not implemented as a real adapter; use /api/v1/payment/simulate only behind explicit NODE_ENV guards');
}
