import { createHmac } from 'node:crypto';
import { headers } from 'next/headers';
import { loadEnv } from '@puntaqui/config';
import { consumeRateLimit, type Database } from '@puntaqui/db';
import { trustedClientIpFromForwardedFor } from '@puntaqui/security';

export interface RateLimitRule {
  namespace: string;
  subject: string;
  limit: number;
  windowMs: number;
}

/**
 * Apache is the only peer allowed to reach the loopback Next.js socket. It
 * appends its perceived client to X-Forwarded-For, so only the rightmost valid
 * address is trusted. Arbitrary leftmost values and CF-Connecting-IP are not
 * accepted directly by the application.
 */
function secret(): string {
  const env = loadEnv();
  if (env.ipHashSecret !== undefined) return env.ipHashSecret;
  if (env.nodeEnv === 'production') {
    throw new Error('IP_HASH_SECRET is required for production rate limiting');
  }
  return 'puntaqui-development-rate-limit-key';
}

export function rateLimitSubject(namespace: string, value: string): string {
  return createHmac('sha256', secret()).update(`${namespace}\n${value}`).digest('hex');
}

export async function requestIpSubject(): Promise<string> {
  const requestHeaders = await headers();
  const ip = trustedClientIpFromForwardedFor(requestHeaders.get('x-forwarded-for')) ?? 'unknown';
  return rateLimitSubject('client-ip', ip);
}

export async function allowRateLimitedAction(
  db: Database,
  rules: RateLimitRule[],
): Promise<boolean> {
  for (const rule of rules) {
    const result = await consumeRateLimit(db, {
      key: `${rule.namespace}:${rateLimitSubject(rule.namespace, rule.subject)}`,
      limit: rule.limit,
      windowMs: rule.windowMs,
    });
    if (!result.allowed) return false;
  }
  return true;
}
