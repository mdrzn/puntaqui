import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createDatabase,
  runMigrations,
  schema,
  seedRestaurantDemo,
  getSafetyBudget,
  reserveSafetyLookup,
  type DatabaseHandle,
} from '@puntaqui/db';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import {
  claimNextJob,
  completeJob,
  enqueueJob,
  ensureRecurringJobs,
  failJob,
  safeJobErrorMessage,
  scheduleNextOccurrence,
} from '../src/queue';
import {
  aggregateRecentDays,
  cleanupEphemeralSecurityRows,
  cleanupExpiredSessions,
  cleanupOldEvents,
  enqueueDueSafetyChecks,
  processDestinationSafetyCheck,
} from '../src/handlers';
import type { DestinationSafetyResult } from '@puntaqui/security';
import { BudgetedWebRisk } from '../src/web-risk';

let handle: DatabaseHandle;
let seeded: Awaited<ReturnType<typeof seedRestaurantDemo>>;

beforeAll(async () => {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const url = requireTestDatabaseUrl();
  await runMigrations(url);
  handle = createDatabase(url, { max: 4 });
});

beforeEach(async () => {
  await truncateAllTables(handle.db);
  seeded = await seedRestaurantDemo(handle.db, { trustedTestFixture: true });
});

afterAll(async () => {
  await handle?.close();
});

describe('job queue', () => {
  test('enqueue → claim → complete lifecycle', async () => {
    await enqueueJob(handle.db, 'analytics.cleanup', {});
    const job = await claimNextJob(handle.db, 'worker-test');
    expect(job).not.toBeNull();
    expect(job!.type).toBe('analytics.cleanup');
    expect(job!.status).toBe('running');
    expect(job!.attempts).toBe(1);

    // While running, nothing else is claimable.
    expect(await claimNextJob(handle.db, 'worker-2')).toBeNull();

    await completeJob(handle.db, job!.id);
    const [row] = await handle.db.select().from(schema.jobs).where(eq(schema.jobs.id, job!.id));
    expect(row!.status).toBe('done');
    expect(row!.finishedAt).not.toBeNull();
  });

  test('future jobs are not claimed early', async () => {
    await enqueueJob(handle.db, 'analytics.cleanup', {}, new Date(Date.now() + 60_000));
    expect(await claimNextJob(handle.db, 'worker-test')).toBeNull();
  });

  test('reclaims a running job after the conservative lock timeout', async () => {
    await enqueueJob(handle.db, 'analytics.cleanup', {});
    const firstClaim = await claimNextJob(handle.db, 'crashed-worker');
    expect(firstClaim).not.toBeNull();
    await handle.db
      .update(schema.jobs)
      .set({ lockedAt: new Date(Date.now() - 16 * 60 * 1000) })
      .where(eq(schema.jobs.id, firstClaim!.id));

    let reclaimedCount = 0;
    const reclaimed = await claimNextJob(handle.db, 'replacement-worker', {
      onStaleJobsReclaimed: (count) => {
        reclaimedCount = count;
      },
    });
    expect(reclaimed?.id).toBe(firstClaim!.id);
    expect(reclaimed?.attempts).toBe(2);
    expect(reclaimed?.lockedBy).toBe('replacement-worker');
    expect(reclaimedCount).toBe(1);
  });

  test('persisted/logged job errors are bounded and redact credentials', () => {
    const databaseUrl = ['postgresql://user:', 'credential@localhost/db'].join('');
    const message = safeJobErrorMessage(
      new Error(`connect ${databaseUrl}?key=provider-token ${'x'.repeat(800)}`),
    );
    expect(message).not.toContain('credential');
    expect(message).not.toContain('provider-token');
    expect(message).toContain('[database-url-redacted]');
    expect(message.length).toBeLessThanOrEqual(500);
  });

  test('failures requeue with backoff until maxAttempts, then park as failed', async () => {
    await enqueueJob(handle.db, 'analytics.cleanup', {}, new Date(), { maxAttempts: 2 });
    let job = await claimNextJob(handle.db, 'worker-test');
    await failJob(handle.db, job!, new Error('boom'));
    let [row] = await handle.db.select().from(schema.jobs).where(eq(schema.jobs.id, job!.id));
    expect(row!.status).toBe('queued');
    expect(row!.lastError).toContain('boom');
    expect(row!.runAt.getTime()).toBeGreaterThan(Date.now());

    // Make it due again, fail again → attempts exhausted.
    await handle.db
      .update(schema.jobs)
      .set({ runAt: new Date() })
      .where(eq(schema.jobs.id, job!.id));
    job = await claimNextJob(handle.db, 'worker-test');
    await failJob(handle.db, job!, new Error('boom 2'));
    [row] = await handle.db.select().from(schema.jobs).where(eq(schema.jobs.id, job!.id));
    expect(row!.status).toBe('failed');
  });

  test('ensureRecurringJobs is idempotent', async () => {
    await Promise.all(Array.from({ length: 5 }, () => ensureRecurringJobs(handle.db)));
    const rows = await handle.db.select().from(schema.jobs);
    const types = rows.map((row) => row.type).sort();
    expect(types).toEqual([
      'analytics.aggregate_day',
      'analytics.cleanup',
      'auth.cleanup_sessions',
      'safety.enqueue_due',
      'security.cleanup_ephemeral',
    ]);
    expect(new Set(rows.map((row) => row.deduplicationKey)).size).toBe(5);
  });

  test('repeated next-occurrence scheduling cannot duplicate a recurring job', async () => {
    await Promise.all([
      scheduleNextOccurrence(handle.db, 'analytics.cleanup'),
      scheduleNextOccurrence(handle.db, 'analytics.cleanup'),
      scheduleNextOccurrence(handle.db, 'analytics.cleanup'),
    ]);
    const rows = await handle.db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.type, 'analytics.cleanup'));
    expect(rows).toHaveLength(1);
  });
});

function safetyResult(
  status: DestinationSafetyResult['status'],
  overrides: Partial<DestinationSafetyResult> = {},
): DestinationSafetyResult {
  return {
    status,
    reason: status === 'safe' ? null : 'test_reason',
    normalizedUrl: 'https://ristorante-demo.example/prenota',
    finalUrl: 'https://ristorante-demo.example/prenota',
    hostname: 'ristorante-demo.example',
    httpStatus: 200,
    redirectChain: [],
    threatTypes: [],
    providerExpiresAt: null,
    ...overrides,
  };
}

async function currentVersion() {
  const [row] = await handle.db
    .select({
      destinationId: schema.destinations.id,
      versionId: schema.destinationVersions.id,
    })
    .from(schema.destinations)
    .innerJoin(
      schema.destinationVersions,
      eq(schema.destinations.currentVersionId, schema.destinationVersions.id),
    )
    .where(eq(schema.destinations.smartLinkId, seeded.smartLinkId))
    .limit(1);
  return row!;
}

describe('destination safety jobs', () => {
  test('persists a safe decision, expiry, history, and refreshed config', async () => {
    const version = await currentVersion();
    await handle.db
      .update(schema.destinationVersions)
      .set({ safetyStatus: 'pending', safetyCheckedAt: null, safetyExpiresAt: null })
      .where(eq(schema.destinationVersions.id, version.versionId));

    await processDestinationSafetyCheck(
      handle.db,
      { destinationId: version.destinationId, destinationVersionId: version.versionId },
      () => Promise.resolve(safetyResult('safe')),
      new Date('2026-08-18T12:00:00Z'),
    );

    const [stored] = await handle.db
      .select()
      .from(schema.destinationVersions)
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(stored).toMatchObject({ safetyStatus: 'safe', httpStatus: 200 });
    expect(stored!.safetyExpiresAt?.toISOString()).toBe('2026-08-25T12:00:00.000Z');
    expect(await handle.db.select().from(schema.safetyChecks)).toHaveLength(1);
  });

  test('confirmed unsafe becomes ineligible immediately', async () => {
    const version = await currentVersion();
    await processDestinationSafetyCheck(
      handle.db,
      { destinationId: version.destinationId, destinationVersionId: version.versionId },
      () => Promise.resolve(safetyResult('unsafe', { threatTypes: ['MALWARE'] })),
    );
    const [stored] = await handle.db
      .select({ status: schema.destinationVersions.safetyStatus })
      .from(schema.destinationVersions)
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(stored!.status).toBe('unsafe');
    expect(
      await handle.db.select().from(schema.jobs).where(eq(schema.jobs.type, 'destination.notify')),
    ).toHaveLength(1);
  });

  test('one broken destination only notifies once and recovery is silent', async () => {
    const version = await currentVersion();
    const payload = {
      destinationId: version.destinationId,
      destinationVersionId: version.versionId,
    };
    const statuses = [200, 404, 404, 200];
    for (const [i, httpStatus] of statuses.entries()) {
      await processDestinationSafetyCheck(
        handle.db,
        payload,
        () => Promise.resolve(safetyResult('safe', { httpStatus })),
        new Date(Date.UTC(2026, 11, 26, 20, i)),
      );
      const notifications = await handle.db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.type, 'destination.notify'));
      expect(notifications).toHaveLength(i === 0 ? 0 : 1);
    }
  });

  test('a provider outage never promotes a never-safe pending version', async () => {
    const version = await currentVersion();
    await handle.db
      .update(schema.destinationVersions)
      .set({ safetyStatus: 'pending', safetyCheckedAt: null, safetyExpiresAt: null })
      .where(eq(schema.destinationVersions.id, version.versionId));
    await processDestinationSafetyCheck(
      handle.db,
      { destinationId: version.destinationId, destinationVersionId: version.versionId },
      () => Promise.resolve(safetyResult('check_failed', { reason: 'web_risk_not_configured' })),
    );
    const [stored] = await handle.db
      .select({ status: schema.destinationVersions.safetyStatus })
      .from(schema.destinationVersions)
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(stored!.status).toBe('check_failed');

    const [versionWithExpiry] = await handle.db
      .select({ expiresAt: schema.destinationVersions.safetyExpiresAt })
      .from(schema.destinationVersions)
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(versionWithExpiry!.expiresAt!.getTime()).toBeGreaterThanOrEqual(
      Date.now() + 5 * 60 * 60 * 1000 + 59 * 60 * 1000,
    );
  });

  test('provider outage briefly retains recent known-safe but expires old decisions', async () => {
    const version = await currentVersion();
    const now = new Date('2026-08-18T12:00:00Z');
    await handle.db
      .update(schema.destinationVersions)
      .set({
        safetyStatus: 'safe',
        safetyCheckedAt: new Date('2026-08-18T00:00:00Z'),
        safetyExpiresAt: new Date('2026-08-18T01:00:00Z'),
      })
      .where(eq(schema.destinationVersions.id, version.versionId));
    await processDestinationSafetyCheck(
      handle.db,
      { destinationId: version.destinationId, destinationVersionId: version.versionId },
      () => Promise.resolve(safetyResult('check_failed', { reason: 'web_risk_unavailable' })),
      now,
    );
    let [stored] = await handle.db
      .select()
      .from(schema.destinationVersions)
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(stored!.safetyStatus).toBe('safe');
    expect(stored!.safetyCheckedAt?.toISOString()).toBe('2026-08-18T00:00:00.000Z');

    await handle.db
      .update(schema.destinationVersions)
      .set({ safetyCheckedAt: new Date('2026-08-08T11:59:59Z') })
      .where(eq(schema.destinationVersions.id, version.versionId));
    await processDestinationSafetyCheck(
      handle.db,
      { destinationId: version.destinationId, destinationVersionId: version.versionId },
      () => Promise.resolve(safetyResult('check_failed', { reason: 'web_risk_unavailable' })),
      now,
    );
    [stored] = await handle.db
      .select()
      .from(schema.destinationVersions)
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(stored!.safetyStatus).toBe('stale');
  });

  test('queues pending or expired current versions idempotently', async () => {
    const version = await currentVersion();
    await handle.db
      .update(schema.destinationVersions)
      .set({ safetyStatus: 'pending', safetyExpiresAt: null })
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(await enqueueDueSafetyChecks(handle.db)).toBe(1);
    expect(await enqueueDueSafetyChecks(handle.db)).toBe(0);
    const jobs = await handle.db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.type, 'destination.safety_check'));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.maxAttempts).toBe(1);
  });

  test('does not queue a failed version again before its retry deadline', async () => {
    const version = await currentVersion();
    const now = new Date('2026-08-18T12:00:00Z');
    await handle.db
      .update(schema.destinationVersions)
      .set({
        safetyStatus: 'check_failed',
        safetyExpiresAt: new Date('2026-08-18T18:00:00Z'),
      })
      .where(eq(schema.destinationVersions.id, version.versionId));

    expect(await enqueueDueSafetyChecks(handle.db, now)).toBe(0);
    expect(await enqueueDueSafetyChecks(handle.db, new Date('2026-08-18T18:00:00Z'))).toBe(1);
  });
});

async function insertEvent(overrides: Partial<typeof schema.scanEvents.$inferInsert> = {}) {
  await handle.db.insert(schema.scanEvents).values({
    smartLinkId: seeded.smartLinkId,
    occurredAt: new Date(),
    deviceFamily: 'mobile',
    osFamily: 'ios',
    browserFamily: 'safari',
    source: 'qr',
    isBot: false,
    visitorHash: 'a'.repeat(32),
    ...overrides,
  });
}

describe('free service safety policy', () => {
  test.each(['archived', 'disabled'] as const)(
    'skips %s destinations, including already queued work',
    async (mode) => {
      const version = await currentVersion();
      await handle.db
        .update(schema.destinationVersions)
        .set({ safetyStatus: 'pending', safetyExpiresAt: null })
        .where(eq(schema.destinationVersions.id, version.versionId));
      if (mode === 'archived')
        await handle.db
          .update(schema.smartLinks)
          .set({ status: 'archived' })
          .where(eq(schema.smartLinks.id, seeded.smartLinkId));
      else
        await handle.db
          .update(schema.destinations)
          .set({ enabled: false })
          .where(eq(schema.destinations.id, version.destinationId));
      expect(await enqueueDueSafetyChecks(handle.db)).toBe(0);
      const checker = vi.fn(async () => safetyResult('safe'));
      await processDestinationSafetyCheck(
        handle.db,
        { destinationId: version.destinationId, destinationVersionId: version.versionId },
        checker,
      );
      expect(checker).not.toHaveBeenCalled();
    },
  );
  test('refreshes before weekly expiry but not early during outage backoff', async () => {
    const version = await currentVersion();
    const now = new Date('2026-08-18T12:00:00Z');
    await handle.db
      .update(schema.destinationVersions)
      .set({
        safetyStatus: 'safe',
        safetyCheckedAt: new Date('2026-08-11T13:00:00Z'),
        healthCheckedAt: new Date('2026-08-18T07:00:00Z'),
        safetyExpiresAt: new Date('2026-08-18T13:00:00Z'),
      })
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(await enqueueDueSafetyChecks(handle.db, now)).toBe(0);
    await handle.db
      .update(schema.destinationVersions)
      .set({ healthCheckedAt: new Date('2026-08-11T13:00:00Z') })
      .where(eq(schema.destinationVersions.id, version.versionId));
    expect(await enqueueDueSafetyChecks(handle.db, now)).toBe(1);
  });
  test('caches matching URLs and preserves counters across provider instances', async () => {
    const checkUrl = vi.fn(async () => ({ safe: true, threatTypes: [] }));
    const provider = new BudgetedWebRisk(handle.db, { checkUrl });
    await provider.forCheck(false).checkUrl('https://puntaqui.it/esempio/ristorante/menu');
    await provider.forCheck(true).checkUrl('https://puntaqui.it/esempio/ristorante/menu');
    expect(checkUrl).toHaveBeenCalledTimes(1);
    expect((await getSafetyBudget(handle.db)).new.used).toBe(1);
    await new BudgetedWebRisk(handle.db, { checkUrl })
      .forCheck(true)
      .checkUrl('https://puntaqui.it/esempio/ristorante/menu');
    expect((await getSafetyBudget(handle.db)).recurring.used).toBe(1);
  });
  test('atomic budget stops provider calls and preserves recurring allowance', async () => {
    await reserveSafetyLookup(handle.db, 'new');
    const budget = await getSafetyBudget(handle.db);
    await handle.db
      .update(schema.rateLimitBuckets)
      .set({ count: 19999 })
      .where(eq(schema.rateLimitBuckets.key, `web-risk:${budget.month}:new`));
    const results = await Promise.all(
      Array.from({ length: 5 }, () => reserveSafetyLookup(handle.db, 'new')),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    const checkUrl = vi.fn(async () => ({ safe: true, threatTypes: [] }));
    const provider = new BudgetedWebRisk(handle.db, { checkUrl });
    await expect(provider.forCheck(false).checkUrl('https://puntaqui.it/')).rejects.toThrow(
      'web_risk_budget_exhausted',
    );
    expect(checkUrl).not.toHaveBeenCalled();
    await provider.forCheck(true).checkUrl('https://puntaqui.it/');
    expect(checkUrl).toHaveBeenCalledTimes(1);
  });
  test('provider errors consume one attempt and are not cached', async () => {
    const checkUrl = vi.fn(async () => {
      throw new Error('test provider outage');
    });
    const provider = new BudgetedWebRisk(handle.db, { checkUrl });
    await expect(provider.forCheck(false).checkUrl('https://puntaqui.it/')).rejects.toThrow(
      'test provider outage',
    );
    await expect(provider.forCheck(false).checkUrl('https://puntaqui.it/')).rejects.toThrow(
      'test provider outage',
    );
    expect((await getSafetyBudget(handle.db)).new.used).toBe(2);
  });
});

describe('aggregateRecentDays', () => {
  test('aggregates non-bot scans and distinct visitors per Rome day', async () => {
    await insertEvent({ visitorHash: '1'.repeat(32) });
    await insertEvent({ visitorHash: '1'.repeat(32) });
    await insertEvent({ visitorHash: '2'.repeat(32), source: 'direct', deviceFamily: 'desktop' });
    await insertEvent({ isBot: true }); // excluded

    await aggregateRecentDays(handle.db);

    const rows = await handle.db
      .select()
      .from(schema.dailyLinkStats)
      .where(eq(schema.dailyLinkStats.smartLinkId, seeded.smartLinkId));
    expect(rows).toHaveLength(1);
    const stats = rows[0]!;
    expect(stats.scans).toBe(3);
    expect(stats.estimatedUniqueVisitors).toBe(2);
    const breakdowns = stats.breakdowns as Record<string, Record<string, number>>;
    expect(breakdowns.bySource).toEqual({ qr: 2, direct: 1 });
    expect(breakdowns.byDevice).toEqual({ mobile: 2, desktop: 1 });
  });

  test('re-running is idempotent (upsert, not accumulate)', async () => {
    await insertEvent();
    await aggregateRecentDays(handle.db);
    await aggregateRecentDays(handle.db);
    const rows = await handle.db.select().from(schema.dailyLinkStats);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.scans).toBe(1);
  });
});

describe('cleanupOldEvents', () => {
  test('removes events past retention, keeps recent ones', async () => {
    await insertEvent({ occurredAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000) });
    await insertEvent({ occurredAt: new Date() });
    const removed = await cleanupOldEvents(handle.db, 90);
    expect(removed).toBe(1);
    const rows = await handle.db.select().from(schema.scanEvents);
    expect(rows).toHaveLength(1);
  });
});

describe('cleanupExpiredSessions', () => {
  test('deletes expired sessions and preserves live sessions', async () => {
    const [workspace] = await handle.db
      .select({ ownerUserId: schema.workspaces.ownerUserId })
      .from(schema.workspaces)
      .where(eq(schema.workspaces.id, seeded.workspaceId));
    await handle.db.insert(schema.sessions).values([
      {
        userId: workspace!.ownerUserId,
        tokenHash: 'expired-session',
        expiresAt: new Date(Date.now() - 1000),
      },
      {
        userId: workspace!.ownerUserId,
        tokenHash: 'live-session',
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);

    expect(await cleanupExpiredSessions(handle.db)).toBe(1);
    const rows = await handle.db.select().from(schema.sessions);
    expect(rows.map((row) => row.tokenHash)).toEqual(['live-session']);
  });
});

describe('cleanupEphemeralSecurityRows', () => {
  test('removes expired buckets and tokens', async () => {
    const [workspace] = await handle.db
      .select({ ownerUserId: schema.workspaces.ownerUserId })
      .from(schema.workspaces)
      .where(eq(schema.workspaces.id, seeded.workspaceId));
    await handle.db.insert(schema.rateLimitBuckets).values({
      key: 'expired',
      count: 1,
      windowStartedAt: new Date(Date.now() - 120_000),
      expiresAt: new Date(Date.now() - 60_000),
    });
    await handle.db.insert(schema.verificationTokens).values({
      tokenHash: 'expired-token',
      userId: workspace!.ownerUserId,
      purpose: 'email_verification',
      expiresAt: new Date(Date.now() - 60_000),
    });
    expect(await cleanupEphemeralSecurityRows(handle.db)).toEqual({
      rateLimitBuckets: 1,
      verificationTokens: 1,
    });
  });
});
