import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import {
  createDatabase,
  runMigrations,
  schema,
  seedRestaurantDemo,
  type DatabaseHandle,
} from '../src/index';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import { getLinkStats, listScanCounts, type ServiceContext } from '../src/services';

let handle: DatabaseHandle;
let ctx: ServiceContext;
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
  ctx = { db: handle.db, actorUserId: null };
});

afterAll(async () => {
  await handle?.close();
});

const DAY_MS = 24 * 60 * 60 * 1000;

async function insertEvent(overrides: Partial<typeof schema.scanEvents.$inferInsert> = {}) {
  const [dest] = await handle.db
    .select({ id: schema.destinations.id })
    .from(schema.destinations)
    .limit(1);
  await handle.db.insert(schema.scanEvents).values({
    smartLinkId: seeded.smartLinkId,
    destinationId: dest!.id,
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

describe('getLinkStats', () => {
  test('returns totals, timeline and breakdowns for the window', async () => {
    await insertEvent({ visitorHash: '1'.repeat(32) });
    await insertEvent({ visitorHash: '1'.repeat(32), source: 'direct', deviceFamily: 'desktop' });
    await insertEvent({
      visitorHash: '2'.repeat(32),
      occurredAt: new Date(Date.now() - 2 * DAY_MS),
    });
    await insertEvent({ isBot: true }); // never counted
    await insertEvent({
      occurredAt: new Date(Date.now() - 35 * DAY_MS), // previous 30-day period
    });
    await insertEvent({
      occurredAt: new Date(Date.now() - 70 * DAY_MS), // outside both 30-day periods
    });

    const result = await getLinkStats(ctx, {
      workspaceId: seeded.workspaceId,
      smartLinkId: seeded.smartLinkId,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    const stats = result.value;

    expect(stats.periodDays).toBe(30);
    expect(stats.totalScans).toBe(3);
    expect(stats.previousTotalScans).toBe(1);
    expect(stats.todayScans).toBe(2);
    expect(stats.estimatedUniqueVisitors).toBe(2); // hash "1" today + hash "2" two days ago
    expect(stats.timeline).toHaveLength(30);
    expect(stats.timeline.reduce((sum, day) => sum + day.scans, 0)).toBe(3);
    expect(stats.timeline.at(-1)?.scans).toBe(2);

    expect(stats.bySource).toEqual([
      { key: 'qr', scans: 2 },
      { key: 'direct', scans: 1 },
    ]);
    expect(stats.byDevice[0]).toEqual({ key: 'mobile', scans: 2 });
    expect(stats.byDestination[0]?.scans).toBe(3);
    expect(stats.byDestination[0]?.key).toBeTruthy(); // destination label
  });

  test('empty stats for a link with no events', async () => {
    const result = await getLinkStats(ctx, {
      workspaceId: seeded.workspaceId,
      smartLinkId: seeded.smartLinkId,
    });
    if (!result.ok) throw new Error('unreachable');
    expect(result.value.totalScans).toBe(0);
    expect(result.value.previousTotalScans).toBe(0);
    expect(result.value.timeline).toHaveLength(30);
  });

  test('supports the 7-day and 90-day reporting periods', async () => {
    await insertEvent();
    await insertEvent({ occurredAt: new Date(Date.now() - 8 * DAY_MS) });
    await insertEvent({ occurredAt: new Date(Date.now() - 60 * DAY_MS) });

    const sevenDays = await getLinkStats(ctx, {
      workspaceId: seeded.workspaceId,
      smartLinkId: seeded.smartLinkId,
      days: 7,
    });
    if (!sevenDays.ok) throw new Error('unreachable');
    expect(sevenDays.value.periodDays).toBe(7);
    expect(sevenDays.value.totalScans).toBe(1);
    expect(sevenDays.value.previousTotalScans).toBe(1);
    expect(sevenDays.value.timeline).toHaveLength(7);

    const ninetyDays = await getLinkStats(ctx, {
      workspaceId: seeded.workspaceId,
      smartLinkId: seeded.smartLinkId,
      days: 90,
    });
    if (!ninetyDays.ok) throw new Error('unreachable');
    expect(ninetyDays.value.periodDays).toBe(90);
    expect(ninetyDays.value.totalScans).toBe(3);
    expect(ninetyDays.value.previousTotalScans).toBeNull();
    expect(ninetyDays.value.timeline).toHaveLength(90);
  });

  test('wrong workspace gets not_found', async () => {
    const result = await getLinkStats(ctx, {
      workspaceId: '00000000-0000-0000-0000-000000000000',
      smartLinkId: seeded.smartLinkId,
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });
});

describe('listScanCounts', () => {
  test('returns per-link today and 30-day counts for the workspace', async () => {
    await insertEvent();
    await insertEvent({ occurredAt: new Date(Date.now() - 5 * DAY_MS) });
    const counts = await listScanCounts(ctx, { workspaceId: seeded.workspaceId });
    expect(counts[seeded.smartLinkId]).toEqual({ today: 1, last30Days: 2 });
  });
});
