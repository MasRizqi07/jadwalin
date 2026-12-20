import { DefaultAzureCredential } from '@azure/identity';
import { QueueClient } from '@azure/storage-queue';
import { app, type InvocationContext, type Timer } from '@azure/functions';
import {
  isAcsEmailConfigured, queuedEmailFromPayload
} from '../domain/email.js';
import { getRepository } from '../domain/postgres.js';

const queueName = 'jadwalin-outbox';

app.timer('outboxPublisher', {
  schedule: '0 */1 * * * *',
  handler: async (_timer: Timer, context: InvocationContext) => {
    if (!isAcsEmailConfigured()) {
      context.log('Email provider is not configured; pending outbox messages were left untouched.');
      return;
    }
    const storageAccountName = process.env.JADWALIN_STORAGE_ACCOUNT_NAME;
    if (!storageAccountName || !/^[a-z0-9]{3,24}$/.test(storageAccountName)) {
      throw new Error('outbox_storage_not_configured');
    }
    const repository = getRepository();
    const queue = new QueueClient(
      `https://${storageAccountName}.queue.core.windows.net/${queueName}`,
      new DefaultAzureCredential()
    );
    await queue.createIfNotExists();
    const events = await repository.claimOutboxBatch(20);
    for (const event of events) {
      try {
        const message = queuedEmailFromPayload(event.id, event.payload);
        await queue.sendMessage(JSON.stringify(message));
        await repository.markOutboxPublished(event.id);
      } catch (error) {
        await repository.releaseOutboxPublication(event.id);
        context.error('An outbox email could not be published; it remains eligible for retry.');
        throw error;
      }
    }
  }
});
