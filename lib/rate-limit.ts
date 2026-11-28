/**
 * Fixed window counters held in process memory. The architecture runs one Node
 * process for the whole app, so a Map is enough; a second process would need
 * these counts in Postgres alongside the queue.
 */
type Window = { count: number; resetAt: number };

const buckets = new Map<string, Window>();
const MAX_BUCKETS = 5_000;

export type LimitVerdict =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

/** Counts one use of a key, and says when the key has gone over its limit. */
export function takeToken(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): LimitVerdict {
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) sweep(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  bucket.count += 1;
  return { allowed: true };
}

/**
 * Groups requests by client. Behind a proxy the forwarded header is set by that
 * proxy; on a direct connection a client can send its own, which is why the
 * audit route also carries a process wide cap that no header can move.
 */
export function clientKey(request: Request, scope: string): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip")?.trim() || "direct";
  return `${scope}:${ip}`;
}

function sweep(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}
