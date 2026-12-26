import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createDatabase,
  runMigrations,
  schema,
  seedRestaurantDemo,
  type DatabaseHandle,
} from '@puntaqui/db';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import { computeVisitorHash } from '@puntaqui/analytics';
import { buildApp } from '../src/app';
import { PgEventSink } from '../src/event-sink';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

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

async function buildWithSink() {
  const sink = new PgEventSink(handle.db, { flushIntervalMs: 60_000 });
  const app = await buildApp({
    db: handle.db,
    eventSink: sink,
    ipHashSecret: 'segreto-di-test',
  });
  return { app, sink };
}

function events() {
  return handle.db
    .select()
    .from(schema.scanEvents)
    .where(eq(schema.scanEvents.smartLinkId, seeded.smartLinkId));
}

describe('scan event recording', () => {
  test('a redirect records a privacy-minimized event after flush', async () => {
    const { app, sink } = await buildWithSink();
    const response = await app.inject({
      method: 'GET',
      url: '/aperitivo',
      headers: {
        host: 'pqui.it',
        'user-agent': IPHONE_UA,
        'cf-ipcountry': 'IT',
        referer: 'https://www.instagram.com/p/abc',
        'x-forwarded-for': '198.51.100.66, 203.0.113.7',
      },
    });
    expect(response.statusCode).toBe(302);

    expect(await events()).toHaveLength(0); // not yet flushed
    await sink.flush();
    const rows = await events();
    expect(rows).toHaveLength(1);
    const event = rows[0]!;
    expect(event.countryCode).toBe('IT');
    expect(event.deviceFamily).toBe('mobile');
    expect(event.osFamily).toBe('ios');
    expect(event.browserFamily).toBe('safari');
    expect(event.referrerHostname).toBe('www.instagram.com');
    expect(event.source).toBe('direct');
    expect(event.isBot).toBe(false);
    expect(event.visitorHash).toMatch(/^[0-9a-f]{32}$/);
    expect(event.visitorHash).not.toContain('203.0.113.7');
    expect(event.visitorHash).toBe(
      computeVisitorHash('203.0.113.7', IPHONE_UA, event.occurredAt, 'segreto-di-test'),
    );
    expect(event.destinationVersionId).not.toBeNull();
    const [link] = await handle.db
      .select({ configRevision: schema.smartLinks.configRevision })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.id, seeded.smartLinkId));
    expect(event.configRevision).toBe(link!.configRevision);
    await app.close();
  });

  test('the ?src=qr marker classifies the source as qr', async () => {
    const { app, sink } = await buildWithSink();
    await app.inject({ method: 'GET', url: '/aperitivo?src=qr', headers: { host: 'pqui.it' } });
    await sink.flush();
    expect((await events())[0]?.source).toBe('qr');
    await app.close();
  });

  test('bot user agents are flagged', async () => {
    const { app, sink } = await buildWithSink();
    await app.inject({
      method: 'GET',
      url: '/aperitivo',
      headers: { host: 'pqui.it', 'user-agent': 'curl/8.5.0' },
    });
    await sink.flush();
    expect((await events())[0]?.isBot).toBe(true);
    await app.close();
  });

  test('neutral responses record nothing', async () => {
    const { app, sink } = await buildWithSink();
    await app.inject({ method: 'GET', url: '/sconosciuto', headers: { host: 'pqui.it' } });
    await sink.flush();
    expect(await events()).toHaveLength(0);
    await app.close();
  });

  test('a batch of events flushes in one insert', async () => {
    const { app, sink } = await buildWithSink();
    for (let i = 0; i < 5; i += 1) {
      await app.inject({ method: 'GET', url: '/aperitivo', headers: { host: 'pqui.it' } });
    }
    await sink.flush();
    expect(await events()).toHaveLength(5);
    await app.close();
  });
});

describe('analytics failure isolation', () => {
  test('a broken analytics database never delays or breaks redirects', async () => {
    const broken = createDatabase(requireTestDatabaseUrl(), { max: 1 });
    await broken.close(); // sink writes will now fail
    const sink = new PgEventSink(broken.db, { flushIntervalMs: 60_000 });
    const app = await buildApp({
      db: handle.db,
      eventSink: sink,
      ipHashSecret: 'segreto-di-test',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/aperitivo',
      headers: { host: 'pqui.it' },
    });
    expect(response.statusCode).toBe(302);
    await expect(sink.flush()).resolves.toBeUndefined(); // drops, never throws
    expect(sink.stats.dropped).toBeGreaterThan(0);
    await app.close();
  });

  test('a full queue drops new events instead of growing unbounded', async () => {
    const sink = new PgEventSink(handle.db, {
      flushIntervalMs: 60_000,
      maxQueue: 3,
      maxBatch: 100,
    });
    const app = await buildApp({ db: handle.db, eventSink: sink, ipHashSecret: 's' });
    for (let i = 0; i < 6; i += 1) {
      await app.inject({ method: 'GET', url: '/aperitivo', headers: { host: 'pqui.it' } });
    }
    expect(sink.stats.dropped).toBeGreaterThanOrEqual(3);
    await sink.flush();
    expect((await events()).length).toBeLessThanOrEqual(3);
    await app.close();
  });
});
