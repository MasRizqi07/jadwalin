export type OutboxMessage = { id: string; eventType: string; payload: unknown; deliveredAt?: string };

export class Outbox {
  private messages: OutboxMessage[] = [];
  enqueue(eventType: string, payload: unknown) {
    const message = { id: `outbox-${Date.now()}-${this.messages.length}`, eventType, payload };
    this.messages.push(message);
    return message;
  }
  pending() { return this.messages.filter((x) => !x.deliveredAt); }
  markDelivered(id: string) {
    const message = this.messages.find((x) => x.id === id);
    if (message) message.deliveredAt = new Date().toISOString();
  }
}
