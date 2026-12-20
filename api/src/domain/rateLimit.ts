export type RateLimitConfig = {
  windowMs: number;
  max: number;
};

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  check(key: string, config: RateLimitConfig, now = Date.now()): RateLimitResult {
    const cutoff = now - config.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (timestamps.length >= config.max) {
      const oldest = timestamps[0]!;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + config.windowMs - now) / 1000));
      this.buckets.set(key, timestamps);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    timestamps.push(now);
    this.buckets.set(key, timestamps);
    // Bound map size in long-lived Function instances.
    if (this.buckets.size > 5_000) {
      for (const [entryKey, list] of this.buckets.entries()) {
        if (list.every((ts) => ts <= cutoff)) this.buckets.delete(entryKey);
      }
    }
    return { allowed: true, remaining: Math.max(0, config.max - timestamps.length), retryAfterSeconds: 0 };
  }

  reset() {
    this.buckets.clear();
  }
}

export function clientIpFromHeaders(headers: Pick<Headers, 'get'>): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const clientIp = headers.get('x-client-ip')?.trim();
  if (clientIp) return clientIp.slice(0, 64);
  return 'unknown';
}
