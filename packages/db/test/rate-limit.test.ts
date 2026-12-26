import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { createDatabase, runMigrations, type DatabaseHandle } from '../src/index';
import { cleanupExpiredRateLimits, consumeRateLimit } from '../src/rate-limit';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';

let handle: DatabaseHandle;

beforeAll(async () => {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const url = requireTestDatabaseUrl();
  await runMigrations(url);
  handle = createDatabase(url, { max: 12 });
});

beforeEach(async () => {
  await truncateAllTables(handle.db);
});

afterAll(async () => {
  await handle?.close();
});

describe('PostgreSQL rate limiter', () => {
  test('enforces a limit atomically under concurrent requests', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        consumeRateLimit(handle.db, { key: 'login:ip:test', limit: 5, windowMs: 60_000 }),
      ),
    );
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
  });

  test('starts a fresh counter after the window expires', async () => {
    const start = new Date('2026-08-18T00:00:00Z');
    await consumeRateLimit(handle.db, {
      key: 'public:test',
      limit: 1,
      windowMs: 60_000,
      now: start,
    });
    expect(
      (
        await consumeRateLimit(handle.db, {
          key: 'public:test',
          limit: 1,
          windowMs: 60_000,
          now: new Date('2026-08-18T00:00:30Z'),
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await consumeRateLimit(handle.db, {
          key: 'public:test',
          limit: 1,
          windowMs: 60_000,
          now: new Date('2026-08-18T00:01:00Z'),
        })
      ).allowed,
    ).toBe(true);
  });

  test('cleans expired buckets', async () => {
    await consumeRateLimit(handle.db, {
      key: 'cleanup:test',
      limit: 1,
      windowMs: 60_000,
      now: new Date('2026-08-18T00:00:00Z'),
    });
    expect(await cleanupExpiredRateLimits(handle.db, new Date('2026-08-18T00:01:00Z'))).toBe(1);
  });
});
