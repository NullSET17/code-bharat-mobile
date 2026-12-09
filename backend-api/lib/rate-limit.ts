const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const MAX_TRACKED_IPS = 2_000;

const ipRequestTimestamps = new Map<string, number[]>();

/**
 * Safely extracts the originating client IP from proxy headers
 * (`x-forwarded-for` comma-separated chains, falling back to `x-real-ip`).
 */
export function extractClientIp(request: Request): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const chain = forwardedFor
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0 && part.length <= 64);

    for (const candidate of chain) {
      if (candidate.toLowerCase() !== 'unknown') {
        return candidate.replace(/[^\w.:-]/g, '');
      }
    }
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp && realIp.length <= 64) {
    return realIp.replace(/[^\w.:-]/g, '');
  }

  return 'unknown';
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window IP rate limiter. Prunes expired timestamps outside the
 * 60-second sliding window on every evaluation.
 */
export function checkSlidingWindowRateLimit(
  ip: string,
  nowMs: number = Date.now(),
  bucketKey: string = 'default'
): RateLimitResult {
  const mapKey = `${bucketKey}:${ip}`;
  const windowStart = nowMs - RATE_LIMIT_WINDOW_MS;
  const existing = ipRequestTimestamps.get(mapKey) ?? [];
  const activeTimestamps = existing.filter((ts) => ts > windowStart);

  if (activeTimestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRequestTimestamps.set(mapKey, activeTimestamps);
    const oldestInWindow = activeTimestamps[0] ?? nowMs;
    const retryAfterMs = Math.max(1_000, oldestInWindow + RATE_LIMIT_WINDOW_MS - nowMs);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
    };
  }

  activeTimestamps.push(nowMs);
  ipRequestTimestamps.set(mapKey, activeTimestamps);

  // Prevent unbounded memory growth across long-lived serverless instances.
  if (ipRequestTimestamps.size > MAX_TRACKED_IPS) {
    for (const [trackedIp, timestamps] of ipRequestTimestamps.entries()) {
      const fresh = timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        ipRequestTimestamps.delete(trackedIp);
      } else {
        ipRequestTimestamps.set(trackedIp, fresh);
      }
      if (ipRequestTimestamps.size <= MAX_TRACKED_IPS) {
        break;
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - activeTimestamps.length),
    retryAfterSeconds: 0,
  };
}
