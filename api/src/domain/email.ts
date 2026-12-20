import { DefaultAzureCredential } from '@azure/identity';
import { EmailClient, KnownEmailSendStatus } from '@azure/communication-email';
import { z } from 'zod';

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
};

export type QueuedEmail = EmailMessage & { id: string };

export interface EmailAdapter {
  send(message: EmailMessage): Promise<void>;
}

export interface EmailDeliveryStore {
  claimOutboxDelivery(id: string): Promise<'claimed' | 'busy' | 'delivered' | 'not_found'>;
  markOutboxDelivered(id: string): Promise<void>;
  releaseOutboxDelivery(id: string): Promise<void>;
}

const emailMessageSchema = z.object({
  to: z.string().email().max(254),
  subject: z.string().trim().min(1).max(200),
  text: z.string().min(1).max(10_000)
});
const queuedEmailSchema = emailMessageSchema.extend({ id: z.string().uuid() });
type EmailConfiguration = { provider?: string; endpoint?: string; senderAddress?: string };

type AzureEmailSender = (endpoint: string, senderAddress: string, message: EmailMessage) => Promise<void>;

function validatedConfiguration(configuration: EmailConfiguration): { endpoint: string; senderAddress: string } | undefined {
  const { provider, endpoint, senderAddress } = configuration;
  if (provider !== 'acs' || !endpoint || !senderAddress) return undefined;
  let parsedEndpoint: URL;
  try { parsedEndpoint = new URL(endpoint); } catch { return undefined; }
  if (
    parsedEndpoint.protocol !== 'https:'
    || !parsedEndpoint.hostname.endsWith('.communication.azure.com')
    || parsedEndpoint.username
    || parsedEndpoint.password
    || parsedEndpoint.pathname !== '/'
    || parsedEndpoint.search
    || parsedEndpoint.hash
    || !z.string().email().max(254).safeParse(senderAddress).success
  ) return undefined;
  return { endpoint: parsedEndpoint.toString(), senderAddress };
}

function environmentConfiguration(): EmailConfiguration {
  return {
    provider: process.env.JADWALIN_EMAIL_PROVIDER,
    endpoint: process.env.JADWALIN_ACS_EMAIL_ENDPOINT,
    senderAddress: process.env.JADWALIN_ACS_EMAIL_SENDER
  };
}

export function isAcsEmailConfigured(configuration = environmentConfiguration()): boolean {
  return Boolean(validatedConfiguration(configuration));
}

export function queuedEmailFromPayload(id: string, payload: unknown): QueuedEmail {
  const candidate = payload && typeof payload === 'object' && !Array.isArray(payload)
    ? { ...payload, id }
    : { id };
  const parsed = queuedEmailSchema.safeParse(candidate);
  if (!parsed.success) throw new Error('invalid_outbox_email_message');
  return parsed.data;
}

async function sendWithAzureCommunicationServices(
  endpoint: string,
  senderAddress: string,
  message: EmailMessage
): Promise<void> {
  const client = new EmailClient(endpoint, new DefaultAzureCredential());
  const operation = await client.beginSend({
    senderAddress,
    content: { subject: message.subject, plainText: message.text },
    recipients: { to: [{ address: message.to }] }
  });
  const result = await operation.pollUntilDone();
  if (result.status !== KnownEmailSendStatus.Succeeded) {
    throw new Error('email_delivery_failed');
  }
}

export class AzureCommunicationEmailAdapter implements EmailAdapter {
  constructor(private readonly configuration = environmentConfiguration(),
    private readonly sendEmail: AzureEmailSender = sendWithAzureCommunicationServices
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const parsed = emailMessageSchema.safeParse(message);
    if (!parsed.success) throw new Error('invalid_email_message');
    const config = validatedConfiguration(this.configuration);
    if (!config) {
      if (this.configuration.provider !== 'acs' || !this.configuration.endpoint || !this.configuration.senderAddress) {
        throw new Error('email_provider_not_configured');
      }
      throw new Error('email_configuration_invalid');
    }
    await this.sendEmail(config.endpoint, config.senderAddress, parsed.data);
  }
}

export async function processQueuedEmail(
  message: unknown,
  adapter: EmailAdapter,
  store: EmailDeliveryStore
): Promise<void> {
  let value = message;
  if (typeof message === 'string') {
    try { value = JSON.parse(message) as unknown; } catch { throw new Error('invalid_outbox_email_message'); }
  }
  const parsed = queuedEmailSchema.safeParse(value);
  if (!parsed.success) throw new Error('invalid_outbox_email_message');
  const claim = await store.claimOutboxDelivery(parsed.data.id);
  if (claim === 'delivered') return;
  if (claim === 'busy') throw new Error('outbox_delivery_in_progress');
  if (claim === 'not_found') throw new Error('outbox_record_not_found');
  try {
    await adapter.send(parsed.data);
    await store.markOutboxDelivered(parsed.data.id);
  } catch (error) {
    await store.releaseOutboxDelivery(parsed.data.id);
    throw error;
  }
}
