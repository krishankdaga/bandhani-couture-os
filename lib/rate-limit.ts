/**
 * In-memory fixed-window rate limiting. State is per server process: on a
 * multi-instance deployment each instance keeps its own counters, which still
 * bounds brute force per instance. Move to a shared store (e.g. Redis) if the
 * app is scaled out horizontally.
 */
type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 50_000;
let lastSweep = 0;

function sweep(now: number) {
  if (now - lastSweep < 60_000 && buckets.size < MAX_BUCKETS) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  // Still too many live keys (e.g. a flood of distinct keys): drop the oldest.
  if (buckets.size >= MAX_BUCKETS) {
    const excess = buckets.size - MAX_BUCKETS / 2;
    let removed = 0;
    for (const key of buckets.keys()) { if (removed++ >= excess) break; buckets.delete(key); }
  }
}

function live(key: string, now: number) {
  const bucket = buckets.get(key);
  return bucket && bucket.resetAt > now ? bucket : undefined;
}

/** Count one request against `key` and say whether it is within `limit` per window. */
export function checkRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  sweep(now);
  const current = live(key, now);
  if (!current) {
    const bucket = { count: 1, resetAt: now + windowMs };
    buckets.set(key, bucket);
    return { allowed: true, remaining: limit - 1, resetAt: bucket.resetAt };
  }
  current.count += 1;
  return { allowed: current.count <= limit, remaining: Math.max(0, limit - current.count), resetAt: current.resetAt };
}

/** True when `key` has already used up `limit` in its current window (does not count this call). */
export function isRateLimited(key: string, limit: number) {
  const now = Date.now();
  const current = live(key, now);
  return current ? { limited: current.count >= limit, resetAt: current.resetAt } : { limited: false, resetAt: now };
}

/** Record one failure (e.g. a wrong password) against `key`. */
export function recordFailure(key: string, windowMs: number) {
  const now = Date.now();
  sweep(now);
  const current = live(key, now);
  if (current) current.count += 1;
  else buckets.set(key, { count: 1, resetAt: now + windowMs });
}

export function resetRateLimit(key: string) {
  buckets.delete(key);
}
