import { sql } from 'drizzle-orm';
import type { Database } from './client.js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAt: Date;
}

/**
 * Consume one slot in an atomic PostgreSQL fixed window. Concurrent requests
 * for the same key serialize through the primary-key upsert; no process-local
 * state or Redis is involved.
 */
export async function consumeRateLimit(
  db: Database,
  input: { key: string; limit: number; windowMs: number; now?: Date },
): Promise<RateLimitResult> {
  if (input.key.length === 0 || input.key.length > 300) throw new Error('Invalid rate-limit key');
  if (!Number.isInteger(input.limit) || input.limit < 1) throw new Error('Invalid rate limit');
  if (!Number.isInteger(input.windowMs) || input.windowMs < 1000) {
    throw new Error('Invalid rate-limit window');
  }
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + input.windowMs);
  const result = await db.execute(sql`
    INSERT INTO rate_limit_buckets (key, count, window_started_at, expires_at)
    VALUES (${input.key}, 1, ${now}, ${expiresAt})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE
        WHEN rate_limit_buckets.expires_at <= ${now} THEN 1
        ELSE rate_limit_buckets.count + 1
      END,
      window_started_at = CASE
        WHEN rate_limit_buckets.expires_at <= ${now} THEN ${now}
        ELSE rate_limit_buckets.window_started_at
      END,
      expires_at = CASE
        WHEN rate_limit_buckets.expires_at <= ${now} THEN ${expiresAt}
        ELSE rate_limit_buckets.expires_at
      END
    RETURNING count, expires_at
  `);
  const row = result.rows[0] as { count: number; expires_at: Date | string } | undefined;
  if (row === undefined) throw new Error('Rate-limit counter update failed');
  const count = Number(row.count);
  return {
    allowed: count <= input.limit,
    remaining: Math.max(0, input.limit - count),
    retryAt: new Date(row.expires_at),
  };
}

export async function cleanupExpiredRateLimits(db: Database, now = new Date()): Promise<number> {
  const result = await db.execute(sql`
    DELETE FROM rate_limit_buckets
    WHERE expires_at <= ${now}
  `);
  return result.rowCount ?? 0;
}
