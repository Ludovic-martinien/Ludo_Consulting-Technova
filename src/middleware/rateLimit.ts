import type { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;
const PRUNE_INTERVAL_MS = 2 * 60 * 1000;
const buckets = new Map<string, Bucket>();

// Periodically evict expired entries to prevent unbounded memory growth.
const pruneTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}, PRUNE_INTERVAL_MS);

if (typeof pruneTimer.unref === 'function') {
  pruneTimer.unref();
}

function resolveClientIp(req: Request): string {
  // Rely on Express req.ip (with app.set('trust proxy', 1)) to resist spoofed X-Forwarded-For chains.
  const direct = typeof req.ip === 'string' && req.ip.trim() ? req.ip.trim() : '';
  if (direct) return direct;
  const socketIp = req.socket?.remoteAddress || '';
  return socketIp || 'unknown';
}

export function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  const { windowMs, max, keyPrefix } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    const clientIp = resolveClientIp(req);
    const key = `${keyPrefix}:${clientIp}`;
    const now = Date.now();
    const current = buckets.get(key);

    if (!current || current.resetAt <= now) {
      if (buckets.size >= MAX_BUCKETS) {
        // Evict expired first; if still full, drop the oldest inserted bucket (Map preserves order).
        for (const [k, b] of buckets) {
          if (b.resetAt <= now) buckets.delete(k);
          if (buckets.size < MAX_BUCKETS) break;
        }
        if (buckets.size >= MAX_BUCKETS) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) buckets.delete(oldestKey);
        }
      }
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (current.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Trop de requêtes effectuées. Veuillez patienter quelques instants avant de réessayer.',
      });
    }

    current.count += 1;
    return next();
  };
}
