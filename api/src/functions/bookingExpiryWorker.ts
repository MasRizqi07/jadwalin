import { app, type InvocationContext, type Timer } from '@azure/functions';
import { getRepository, type JadwalinRepository } from '../domain/postgres.js';

export async function runBookingExpiry(
  repositoryFactory: () => Pick<JadwalinRepository, 'expireStaleBookingsAndHolds'> = getRepository,
  context?: Pick<InvocationContext, 'log'>
): Promise<{ expiredBookings: number; deletedHolds: number }> {
  const result = await repositoryFactory().expireStaleBookingsAndHolds();
  if (result.expiredBookings > 0 || result.deletedHolds > 0) {
    context?.log(`Expired ${result.expiredBookings} unpaid booking(s) and cleaned ${result.deletedHolds} expired hold(s).`);
  }
  return result;
}

app.timer('bookingExpiryWorker', {
  schedule: '0 */5 * * * *',
  handler: async (_timer: Timer, context: InvocationContext) => {
    await runBookingExpiry(getRepository, context);
  }
});
