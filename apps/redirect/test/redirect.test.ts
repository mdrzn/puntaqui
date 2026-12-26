import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createDatabase,
  recompileSmartLink,
  runMigrations,
  schema,
  seedRestaurantDemo,
  type DatabaseHandle,
} from '@puntaqui/db';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import { buildApp } from '../src/app';

// Saturday 2026-07-18. CEST = UTC+2.
const MORNING = '2026-07-18T08:00:00Z'; // 10:00 local → colazione
const EVENING = '2026-07-18T18:00:00Z'; // 20:00 local → cena

let handle: DatabaseHandle;
let app: Awaited<ReturnType<typeof buildApp>>;
let seeded: Awaited<ReturnType<typeof seedRestaurantDemo>>;
let nowInstant = MORNING;

beforeAll(async () => {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const url = requireTestDatabaseUrl();
  await runMigrations(url);
  handle = createDatabase(url, { max: 4 });
  await truncateAllTables(handle.db);
  seeded = await seedRestaurantDemo(handle.db, { trustedTestFixture: true });
  app = await buildApp({
    db: handle.db,
    now: () => nowInstant,
  });
});

afterAll(async () => {
  await app?.close();
  await handle?.close();
});

function get(url: string, host = 'pqui.it') {
  return app.inject({ method: 'GET', url, headers: { host } });
}

describe('redirect hot path', () => {
  test('redirects the demo slug to the morning destination', async () => {
    nowInstant = MORNING;
    const response = await get('/aperitivo');
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://ristorante-demo.example/colazione');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  test('the same URL redirects elsewhere in the evening', async () => {
    nowInstant = EVENING;
    const response = await get('/aperitivo');
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://ristorante-demo.example/cena');
  });

  test('HEAD returns the same status and headers without a body', async () => {
    nowInstant = MORNING;
    const response = await app.inject({
      method: 'HEAD',
      url: '/aperitivo',
      headers: { host: 'pqui.it' },
    });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://ristorante-demo.example/colazione');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  test('the host header port is ignored and slugs are case-normalized', async () => {
    nowInstant = MORNING;
    const response = await app.inject({
      method: 'GET',
      url: '/APERITIVO',
      headers: { host: 'pqui.it:443' },
    });
    expect(response.statusCode).toBe(302);
  });

  test('a ?src=qr marker never affects destination selection', async () => {
    nowInstant = MORNING;
    const response = await get('/aperitivo?src=qr');
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://ristorante-demo.example/colazione');
  });
});

describe('neutral states', () => {
  test('unknown slug returns a neutral 404 with no-store', async () => {
    const response = await get('/sconosciuto');
    expect(response.statusCode).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(response.body).toContain('non è al momento disponibile');
    expect(response.body).not.toMatch(/pause|billing|unsafe|draft/i);
  });

  test('unknown host returns a neutral 404', async () => {
    const response = await get('/aperitivo', 'altro-dominio.example');
    expect(response.statusCode).toBe(404);
  });

  test('malformed slugs return a neutral 404', async () => {
    const response = await get('/ape%20ritivo');
    expect(response.statusCode).toBe(404);
  });

  test('non-GET methods return a neutral 404', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/aperitivo',
      headers: { host: 'pqui.it' },
    });
    expect(response.statusCode).toBe(404);
  });

  test('a paused link returns a neutral 404 indistinguishable from unknown', async () => {
    await handle.db
      .update(schema.smartLinks)
      .set({ status: 'paused' })
      .where(eq(schema.smartLinks.id, seeded.smartLinkId));
    await recompileSmartLink(handle.db, seeded.smartLinkId);

    const paused = await get('/aperitivo');
    expect(paused.statusCode).toBe(404);
    const unknown = await get('/sconosciuto');
    expect(paused.body).toBe(unknown.body);

    await handle.db
      .update(schema.smartLinks)
      .set({ status: 'published' })
      .where(eq(schema.smartLinks.id, seeded.smartLinkId));
    await recompileSmartLink(handle.db, seeded.smartLinkId);
  });
});

describe('destination editing (acceptance criterion 3)', () => {
  test('changing a destination URL changes the redirect without changing the short URL', async () => {
    nowInstant = MORNING;
    const before = await get('/aperitivo');
    expect(before.headers.location).toBe('https://ristorante-demo.example/colazione');

    // Find the colazione destination and publish a new immutable version.
    const dests = await handle.db
      .select()
      .from(schema.destinations)
      .where(eq(schema.destinations.smartLinkId, seeded.smartLinkId));
    const colazione = dests.find((d) => d.label === 'Menu colazione');
    if (!colazione) throw new Error('colazione destination missing');

    const [version] = await handle.db
      .insert(schema.destinationVersions)
      .values({
        destinationId: colazione.id,
        originalUrl: 'https://ristorante-demo.example/colazione-estiva',
        normalizedUrl: 'https://ristorante-demo.example/colazione-estiva',
        hostname: 'ristorante-demo.example',
        safetyStatus: 'safe',
        safetyExpiresAt: new Date('2027-01-01T00:00:00Z'),
        safetyCheckedAt: new Date(),
      })
      .returning({ id: schema.destinationVersions.id });
    if (!version) throw new Error('version insert failed');
    await handle.db
      .update(schema.destinations)
      .set({ currentVersionId: version.id })
      .where(eq(schema.destinations.id, colazione.id));
    await recompileSmartLink(handle.db, seeded.smartLinkId);

    const after = await get('/aperitivo');
    expect(after.statusCode).toBe(302);
    expect(after.headers.location).toBe('https://ristorante-demo.example/colazione-estiva');
  });
});

describe('free host', () => {
  test('a link on the free host resolves with its default destination', async () => {
    const [link] = await handle.db
      .insert(schema.smartLinks)
      .values({
        workspaceId: seeded.workspaceId,
        redirectHostId: seeded.freeHostId,
        slug: 'menu',
        title: 'Link gratuito',
        status: 'published',
        publishedAt: new Date(),
      })
      .returning({ id: schema.smartLinks.id });
    if (!link) throw new Error('link insert failed');
    const [destination] = await handle.db
      .insert(schema.destinations)
      .values({ smartLinkId: link.id, label: 'Sito' })
      .returning({ id: schema.destinations.id });
    if (!destination) throw new Error('destination insert failed');
    const [version] = await handle.db
      .insert(schema.destinationVersions)
      .values({
        destinationId: destination.id,
        originalUrl: 'https://esempio.example/menu',
        normalizedUrl: 'https://esempio.example/menu',
        hostname: 'esempio.example',
        safetyStatus: 'safe',
        safetyExpiresAt: new Date('2027-01-01T00:00:00Z'),
        safetyCheckedAt: new Date(),
      })
      .returning({ id: schema.destinationVersions.id });
    if (!version) throw new Error('version insert failed');
    await handle.db
      .update(schema.destinations)
      .set({ currentVersionId: version.id })
      .where(eq(schema.destinations.id, destination.id));
    await handle.db
      .update(schema.smartLinks)
      .set({ defaultDestinationId: destination.id })
      .where(eq(schema.smartLinks.id, link.id));
    await recompileSmartLink(handle.db, link.id);

    const response = await get('/menu', 'puntaqui.com');
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://esempio.example/menu');
  });
});

describe('health endpoints', () => {
  test('healthz reports the process alive', async () => {
    const response = await get('/healthz');
    expect(response.statusCode).toBe(200);
  });

  test('readyz confirms database reachability', async () => {
    const response = await get('/readyz');
    expect(response.statusCode).toBe(200);
  });
});
