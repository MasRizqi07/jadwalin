import { describe, expect, it, vi } from 'vitest';
import { AzureCommunicationEmailAdapter, processQueuedEmail } from './domain/email.js';

const config = {
  provider: 'acs',
  endpoint: 'https://jadwalin.communication.azure.com',
  senderAddress: 'booking@jadwalin.example'
};
const message = {
  id: 'e627b958-95ba-46ec-8e8f-f870fa81b8df',
  to: 'customer@example.test',
  subject: 'Booking confirmed',
  text: 'Your booking is confirmed.'
};

describe('Azure Communication Services email adapter', () => {
  it('fails closed until the provider, endpoint, and sender are configured', async () => {
    const send = vi.fn(async () => undefined);
    const adapter = new AzureCommunicationEmailAdapter({ ...config, provider: undefined }, send);
    await expect(adapter.send(message)).rejects.toThrow('email_provider_not_configured');
    expect(send).not.toHaveBeenCalled();
  });

  it('validates messages and secure ACS endpoints before sending', async () => {
    const send = vi.fn(async () => undefined);
    const adapter = new AzureCommunicationEmailAdapter(config, send);
    await expect(adapter.send({ ...message, to: 'not-an-email' })).rejects.toThrow('invalid_email_message');
    const insecure = new AzureCommunicationEmailAdapter({ ...config, endpoint: 'http://acs.example.test' }, send);
    await expect(insecure.send(message)).rejects.toThrow('email_configuration_invalid');
    const untrusted = new AzureCommunicationEmailAdapter({ ...config, endpoint: 'https://attacker.example' }, send);
    await expect(untrusted.send(message)).rejects.toThrow('email_configuration_invalid');
    expect(send).not.toHaveBeenCalled();
  });

  it('processes validated queue email and propagates delivery failures for retry', async () => {
    const send = vi.fn(async () => undefined);
    const adapter = new AzureCommunicationEmailAdapter(config, send);
    const store = {
      claimOutboxDelivery: vi.fn(async () => 'claimed' as const),
      markOutboxDelivered: vi.fn(async () => undefined),
      releaseOutboxDelivery: vi.fn(async () => undefined)
    };
    await processQueuedEmail(JSON.stringify(message), adapter, store);
    expect(send).toHaveBeenCalledWith(
      'https://jadwalin.communication.azure.com/',
      'booking@jadwalin.example',
      { to: message.to, subject: message.subject, text: message.text }
    );
    expect(store.markOutboxDelivered).toHaveBeenCalledWith(message.id);
    await expect(processQueuedEmail('{invalid-json', adapter, store)).rejects.toThrow('invalid_outbox_email_message');

    const failing = new AzureCommunicationEmailAdapter(config, async () => { throw new Error('acs_unavailable'); });
    await expect(processQueuedEmail(message, failing, store)).rejects.toThrow('acs_unavailable');
    expect(store.releaseOutboxDelivery).toHaveBeenCalledWith(message.id);

    const alreadyDelivered = {
      ...store,
      claimOutboxDelivery: vi.fn(async () => 'delivered' as const)
    };
    const duplicateSend = vi.fn(async () => undefined);
    await processQueuedEmail(message, new AzureCommunicationEmailAdapter(config, duplicateSend), alreadyDelivered);
    expect(duplicateSend).not.toHaveBeenCalled();

    const busy = { ...store, claimOutboxDelivery: vi.fn(async () => 'busy' as const) };
    await expect(processQueuedEmail(message, adapter, busy)).rejects.toThrow('outbox_delivery_in_progress');
  });
});
