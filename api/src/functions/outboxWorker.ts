import { app, InvocationContext } from '@azure/functions';
import { AzureCommunicationEmailAdapter, processQueuedEmail } from '../domain/email.js';
import { getRepository } from '../domain/postgres.js';

app.storageQueue('outboxWorker', {
  queueName: 'jadwalin-outbox',
  connection: 'AzureWebJobsStorage',
  handler: async (message: unknown, context: InvocationContext) => {
    await processQueuedEmail(message, new AzureCommunicationEmailAdapter(), getRepository());
    context.log('An email notification was submitted to the configured provider.');
  }
});
