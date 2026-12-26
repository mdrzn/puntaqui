import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { resolveSmartLink } from '@puntaqui/rules';
import {
  createDatabase,
  findCompiledConfig,
  recompileSmartLink,
  runMigrations,
  schema,
  seedRestaurantDemo,
  type DatabaseHandle,
} from '../src/index';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import {
  addDestination,
  archiveSmartLink,
  clearManualOverride,
  createSmartLink,
  duplicateLink,
  getSmartLinkDetail,
  listSmartLinks,
  pauseSmartLink,
  publishSmartLink,
  replaceSchedule,
  resumeSmartLink,
  setDefaultDestination,
  setManualOverride,
  updateDestinationSettings,
  updateDestinationUrl,
  updateSmartLinkSettings,
  type ServiceContext,
} from '../src/services';

let handle: DatabaseHandle;
let ctx: ServiceContext;
let workspaceId: string;
let hostId: string;
let freeHostId: string;

beforeAll(async () => {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const url = requireTestDatabaseUrl();
  await runMigrations(url);
  handle = createDatabase(url, { max: 4 });
});

beforeEach(async () => {
  await truncateAllTables(handle.db);
  const seeded = await seedRestaurantDemo(handle.db, { trustedTestFixture: true });
  workspaceId = seeded.workspaceId;
  hostId = seeded.premiumHostId;
  freeHostId = seeded.freeHostId;
  const [user] = await handle.db.select({ id: schema.users.id }).from(schema.users).limit(1);
  ctx = { db: handle.db, actorUserId: user?.id ?? null };
});

afterAll(async () => {
  await handle?.close();
});

async function approveDestinations(smartLinkId: string): Promise<void> {
  const rows = await handle.db
    .select({ versionId: schema.destinations.currentVersionId })
    .from(schema.destinations)
    .where(eq(schema.destinations.smartLinkId, smartLinkId));
  const versionIds = rows.flatMap((row) => (row.versionId === null ? [] : [row.versionId]));
  if (versionIds.length > 0) {
    await handle.db
      .update(schema.destinationVersions)
      .set({
        safetyStatus: 'safe',
        safetyCheckedAt: new Date(),
        safetyExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
      .where(inArray(schema.destinationVersions.id, versionIds));
    await recompileSmartLink(handle.db, smartLinkId);
  }
}

async function create(slug = 'pizzeria', url = 'https://pizzeria.example/menu', approve = true) {
  const result = await createSmartLink(ctx, {
    workspaceId,
    redirectHostId: hostId,
    slug,
    title: 'Pizzeria',
    destination: { label: 'Menu', url },
  });
  if (approve && result.ok) await approveDestinations(result.value.smartLinkId);
  return result;
}

describe('production seed safety', () => {
  test('the demonstration uses the normal pending queue unless explicitly a test fixture', async () => {
    await truncateAllTables(handle.db);
    const seeded = await seedRestaurantDemo(handle.db);
    const [link] = await handle.db
      .select({ status: schema.smartLinks.status })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.id, seeded.smartLinkId));
    const versions = await handle.db.select().from(schema.destinationVersions);
    const safetyJobs = await handle.db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.type, 'destination.safety_check'));
    expect(link!.status).toBe('draft');
    expect(new Set(versions.map((version) => version.safetyStatus))).toEqual(new Set(['pending']));
    expect(new Set(versions.map((version) => version.hostname))).toEqual(new Set(['puntaqui.it']));
    expect(
      versions.every((version) =>
        version.normalizedUrl.startsWith('https://puntaqui.it/esempio/ristorante/'),
      ),
    ).toBe(true);
    expect(safetyJobs).toHaveLength(5);
  });
});

describe('createSmartLink', () => {
  test('creates a draft with a default destination and compiled config', async () => {
    const result = await create('pizzeria', 'https://pizzeria.example/menu', false);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');

    const detail = await getSmartLinkDetail(ctx, {
      workspaceId,
      smartLinkId: result.value.smartLinkId,
    });
    expect(detail.ok).toBe(true);
    if (!detail.ok) throw new Error('unreachable');
    expect(detail.value.status).toBe('draft');
    expect(detail.value.defaultDestinationId).toBe(result.value.destinationId);
    expect(detail.value.destinations[0]?.currentUrl).toBe('https://pizzeria.example/menu');
    expect(detail.value.destinations[0]?.safetyStatus).toBe('pending');

    const safetyJobs = await handle.db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.type, 'destination.safety_check'));
    expect(safetyJobs).toHaveLength(1);

    const audits = await handle.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.action, 'smart_link.create'));
    expect(audits).toHaveLength(1);
  });

  test('creates and verifies the selected QR design in the same transaction', async () => {
    const configuration = {
      schemaVersion: 1 as const,
      foreground: '#071c1a',
      background: '#f5f8f7',
      moduleShape: 'rounded' as const,
      finderShape: 'rounded' as const,
      backgroundShape: 'square' as const,
      padding: 4,
      borderRadius: 0,
      frameText: 'SCANSIONA QUI',
    };
    const result = await createSmartLink(ctx, {
      workspaceId,
      redirectHostId: hostId,
      slug: 'qr-coordinato',
      title: 'QR coordinato',
      destination: { label: 'Menu', url: 'https://pizzeria.example/menu' },
      qrDesign: configuration,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');

    const [design] = await handle.db
      .select({ configuration: schema.qrDesigns.configuration })
      .from(schema.qrDesigns)
      .where(eq(schema.qrDesigns.smartLinkId, result.value.smartLinkId));
    expect(design?.configuration).toEqual(configuration);
  });

  test('rolls back Smart Link creation when its QR design is invalid', async () => {
    const result = await createSmartLink(ctx, {
      workspaceId,
      redirectHostId: hostId,
      slug: 'qr-illeggibile',
      title: 'QR illeggibile',
      destination: { label: 'Menu', url: 'https://pizzeria.example/menu' },
      qrDesign: {
        schemaVersion: 1,
        foreground: '#ffffff',
        background: '#ffffff',
        moduleShape: 'square',
        finderShape: 'square',
        frameText: null,
      },
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_design' } });

    const rows = await handle.db
      .select({ id: schema.smartLinks.id })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.slug, 'qr-illeggibile'));
    expect(rows).toHaveLength(0);
  });

  test('normalizes the slug to lowercase', async () => {
    const result = await createSmartLink(ctx, {
      workspaceId,
      redirectHostId: hostId,
      slug: 'PizzeriaNapoli',
      title: 'x',
      destination: { label: 'Menu', url: 'https://pizzeria.example/' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    const detail = await getSmartLinkDetail(ctx, {
      workspaceId,
      smartLinkId: result.value.smartLinkId,
    });
    if (!detail.ok) throw new Error('unreachable');
    expect(detail.value.slug).toBe('pizzerianapoli');
  });

  test.each([
    ['admin', 'invalid_slug'],
    ['paypal-verifica', 'invalid_slug'],
    ['-menu', 'invalid_slug'],
  ])('rejects slug %s with %s', async (slug, code) => {
    const result = await create(slug);
    expect(result).toMatchObject({ ok: false, error: { code } });
  });

  test('rejects a slug already taken on the same host', async () => {
    const result = await create('aperitivo'); // taken by the seed
    expect(result).toMatchObject({ ok: false, error: { code: 'slug_taken' } });
  });

  test('rejects unsafe destination URLs', async () => {
    expect(await create('sicura', 'http://127.0.0.1/x')).toMatchObject({
      ok: false,
      error: { code: 'invalid_url' },
    });
    expect(await create('sicura', 'javascript:alert(1)')).toMatchObject({
      ok: false,
      error: { code: 'invalid_url' },
    });
  });
});

describe('equal free access', () => {
  test('both shared hosts permit multiple links without a paid plan', async () => {
    const [seededLink] = await handle.db
      .select({ id: schema.smartLinks.id })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.slug, 'aperitivo'));
    await archiveSmartLink(ctx, { workspaceId, smartLinkId: seededLink!.id });
    await handle.db
      .update(schema.workspaces)
      .set({ planCode: 'gratis' })
      .where(eq(schema.workspaces.id, workspaceId));

    const wrongHost = await createSmartLink(ctx, {
      workspaceId,
      redirectHostId: hostId,
      slug: 'premium-vietato',
      title: 'Premium vietato',
      destination: { label: 'Menu', url: 'https://pizzeria.example/menu' },
    });
    expect(wrongHost.ok).toBe(true);

    const first = await createSmartLink(ctx, {
      workspaceId,
      redirectHostId: freeHostId,
      slug: 'gratis',
      title: 'Gratis',
      destination: { label: 'Menu', url: 'https://pizzeria.example/menu' },
    });
    expect(first.ok).toBe(true);
    const second = await createSmartLink(ctx, {
      workspaceId,
      redirectHostId: freeHostId,
      slug: 'gratis-due',
      title: 'Gratis due',
      destination: { label: 'Menu', url: 'https://pizzeria.example/menu' },
    });
    expect(second).toMatchObject({ ok: true });
  });

  test('all accounts can schedule and customize destinations', async () => {
    await handle.db
      .update(schema.workspaces)
      .set({ planCode: 'gratis' })
      .where(eq(schema.workspaces.id, workspaceId));
    const [link] = await handle.db
      .select({ id: schema.smartLinks.id, destinationId: schema.smartLinks.defaultDestinationId })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.slug, 'aperitivo'));

    expect(
      await addDestination(ctx, {
        workspaceId,
        smartLinkId: link!.id,
        label: 'Extra',
        url: 'https://pizzeria.example/extra',
      }),
    ).toMatchObject({ ok: true });
    expect(
      await replaceSchedule(ctx, {
        workspaceId,
        smartLinkId: link!.id,
        rules: [
          {
            type: 'weekly',
            destinationId: link!.destinationId!,
            intervals: [{ day: 1, start: '09:00', end: '10:00' }],
          },
        ],
      }),
    ).toMatchObject({ ok: true });
    expect(
      await setManualOverride(ctx, {
        workspaceId,
        smartLinkId: link!.id,
        destinationId: link!.destinationId!,
        mode: 'until_disabled',
      }),
    ).toMatchObject({ ok: true });
  });
});

describe('free service operational limits', () => {
  test('enforces destination limits even with concurrent additions', async () => {
    const [link] = await handle.db
      .select()
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.slug, 'aperitivo'));
    const existing = await handle.db
      .select()
      .from(schema.destinations)
      .where(eq(schema.destinations.smartLinkId, link!.id));
    await handle.db.insert(schema.destinations).values(
      Array.from({ length: 19 - existing.length }, (_, i) => ({
        smartLinkId: link!.id,
        label: `Fixture ${i}`,
        enabled: false,
      })),
    );
    const add = (label: string) =>
      addDestination(ctx, {
        workspaceId,
        smartLinkId: link!.id,
        label,
        url: 'https://puntaqui.it/',
      });
    const results = await Promise.all([add('Last one'), add('Last two')]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({
      ok: false,
      error: { code: 'limit_reached' },
    });
  });
  test('re-enabling an expired destination queues a fresh safety check', async () => {
    const [link] = await handle.db
      .select()
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.slug, 'aperitivo'));
    const [destination] = (
      await handle.db
        .select()
        .from(schema.destinations)
        .where(eq(schema.destinations.smartLinkId, link!.id))
    ).filter((d) => d.id !== link!.defaultDestinationId);
    await handle.db
      .update(schema.destinations)
      .set({ enabled: false })
      .where(eq(schema.destinations.id, destination!.id));
    await handle.db
      .update(schema.destinationVersions)
      .set({ safetyStatus: 'safe', safetyExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.destinationVersions.id, destination!.currentVersionId!));
    expect(
      await updateDestinationSettings(ctx, {
        workspaceId,
        smartLinkId: link!.id,
        destinationId: destination!.id,
        label: destination!.label,
        enabled: true,
      }),
    ).toMatchObject({ ok: true });
    const jobs = await handle.db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.deduplicationKey, `safety:${destination!.currentVersionId}`));
    expect(jobs).toHaveLength(1);
    const [version] = await handle.db
      .select()
      .from(schema.destinationVersions)
      .where(eq(schema.destinationVersions.id, destination!.currentVersionId!));
    expect(version!.safetyExpiresAt!.getTime()).toBeLessThan(Date.now());
  });
  test('concurrent creations cannot exceed the account cap', async () => {
    // The seed already owns one managed link.
    await handle.db.insert(schema.smartLinks).values(
      Array.from({ length: 248 }, (_, i) => ({
        workspaceId,
        redirectHostId: hostId,
        slug: `capacity-${i}`,
        title: 'Capacity fixture',
      })),
    );
    const make = (slug: string) =>
      createSmartLink(ctx, {
        workspaceId,
        redirectHostId: hostId,
        slug,
        title: 'Last slot',
        destination: { label: 'Menu', url: 'https://puntaqui.it/esempio/ristorante/menu' },
      });
    const results = await Promise.all([make('last-slot-one'), make('last-slot-two')]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({
      ok: false,
      error: { code: 'limit_reached' },
    });
  });
  test('exhausted intake budget prevents new URL versions and link creation', async () => {
    const month = new Date().toISOString().slice(0, 7);
    await handle.db.insert(schema.rateLimitBuckets).values({
      key: `web-risk:${month}:new`,
      count: 18000,
      windowStartedAt: new Date(),
      expiresAt: new Date(Date.now() + 86400000),
    });
    const [link] = await handle.db
      .select()
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.slug, 'aperitivo'));
    const ref = { workspaceId, smartLinkId: link!.id };
    expect(
      await addDestination(ctx, { ...ref, label: 'Extra', url: 'https://puntaqui.it/' }),
    ).toMatchObject({ ok: false, error: { code: 'capacity_reached' } });
    expect(
      await updateDestinationUrl(ctx, {
        ...ref,
        destinationId: link!.defaultDestinationId!,
        url: 'https://puntaqui.it/',
      }),
    ).toMatchObject({ ok: false, error: { code: 'capacity_reached' } });
    expect(
      await createSmartLink(ctx, {
        workspaceId,
        redirectHostId: hostId,
        slug: 'capacity-blocked',
        title: 'Blocked',
        destination: { label: 'Menu', url: 'https://puntaqui.it/' },
      }),
    ).toMatchObject({ ok: false, error: { code: 'capacity_reached' } });
  });
});

describe('lifecycle', () => {
  test('publication fails closed while a required destination is pending', async () => {
    const created = await create('pending-link', 'https://pizzeria.example/menu', false);
    if (!created.ok) throw new Error('unreachable');
    expect(
      await publishSmartLink(ctx, {
        workspaceId,
        smartLinkId: created.value.smartLinkId,
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid_state' } });
  });

  test('publish makes the link resolvable on its host', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const published = await publishSmartLink(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
    });
    expect(published.ok).toBe(true);

    const config = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    expect(config).not.toBeNull();
    const resolution = resolveSmartLink(config!, new Date().toISOString());
    expect(resolution).toMatchObject({
      outcome: 'redirect',
      url: 'https://pizzeria.example/menu',
    });
  });

  test('unverified accounts cannot publish', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    await handle.db
      .update(schema.users)
      .set({ emailVerifiedAt: null })
      .where(eq(schema.users.id, ctx.actorUserId!));
    expect(
      await publishSmartLink(ctx, {
        workspaceId,
        smartLinkId: created.value.smartLinkId,
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid_state' } });
  });

  test('pause and resume flip resolvability', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const id = created.value.smartLinkId;
    await publishSmartLink(ctx, { workspaceId, smartLinkId: id });
    await pauseSmartLink(ctx, { workspaceId, smartLinkId: id });

    let config = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    expect(resolveSmartLink(config!, new Date().toISOString()).outcome).toBe('unavailable');

    await resumeSmartLink(ctx, { workspaceId, smartLinkId: id });
    config = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    expect(resolveSmartLink(config!, new Date().toISOString()).outcome).toBe('redirect');
  });

  test('every resolution-affecting mutation advances the stored configuration revision', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const [draft] = await handle.db
      .select({ revision: schema.smartLinks.configRevision })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.id, created.value.smartLinkId));
    expect(draft!.revision).toBeGreaterThan(0);

    await publishSmartLink(ctx, { workspaceId, smartLinkId: created.value.smartLinkId });
    const config = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    expect(config!.configRevision).toBe(draft!.revision + 1);
  });

  test('suspended workspaces and disabled or suspended hosts stop resolving immediately', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    await publishSmartLink(ctx, { workspaceId, smartLinkId: created.value.smartLinkId });
    expect(await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria')).not.toBeNull();

    await handle.db
      .update(schema.workspaces)
      .set({ status: 'suspended' })
      .where(eq(schema.workspaces.id, workspaceId));
    expect(await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria')).toBeNull();
    await handle.db
      .update(schema.workspaces)
      .set({ status: 'active' })
      .where(eq(schema.workspaces.id, workspaceId));

    for (const status of ['disabled', 'suspended'] as const) {
      await handle.db
        .update(schema.redirectHosts)
        .set({ status })
        .where(eq(schema.redirectHosts.id, hostId));
      expect(await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria')).toBeNull();
      await handle.db
        .update(schema.redirectHosts)
        .set({ status: 'active' })
        .where(eq(schema.redirectHosts.id, hostId));
    }
  });

  test('archived links refuse further mutations', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const id = created.value.smartLinkId;
    await archiveSmartLink(ctx, { workspaceId, smartLinkId: id });
    expect(await publishSmartLink(ctx, { workspaceId, smartLinkId: id })).toMatchObject({
      ok: false,
      error: { code: 'invalid_state' },
    });
  });

  test('a wrong workspace cannot touch the link', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const [otherUser] = await handle.db
      .insert(schema.users)
      .values({ email: 'other@test.example', emailNormalized: 'other@test.example' })
      .returning({ id: schema.users.id });
    const [otherWs] = await handle.db
      .insert(schema.workspaces)
      .values({ name: 'Altro', ownerUserId: otherUser!.id })
      .returning({ id: schema.workspaces.id });
    const result = await publishSmartLink(ctx, {
      workspaceId: otherWs!.id,
      smartLinkId: created.value.smartLinkId,
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });
});

describe('destinations', () => {
  test('updateDestinationUrl creates a new immutable version and recompiles', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    await publishSmartLink(ctx, { workspaceId, smartLinkId: created.value.smartLinkId });

    const updated = await updateDestinationUrl(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
      destinationId: created.value.destinationId,
      url: 'https://pizzeria.example/menu-invernale',
    });
    expect(updated.ok).toBe(true);
    const pendingConfig = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    expect(resolveSmartLink(pendingConfig!, new Date().toISOString()).outcome).toBe('unavailable');
    await approveDestinations(created.value.smartLinkId);

    const versions = await handle.db
      .select()
      .from(schema.destinationVersions)
      .where(eq(schema.destinationVersions.destinationId, created.value.destinationId));
    expect(versions).toHaveLength(2);

    const config = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    expect(resolveSmartLink(config!, new Date().toISOString())).toMatchObject({
      url: 'https://pizzeria.example/menu-invernale',
    });
  });

  test('addDestination makes a second destination available for rules', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const added = await addDestination(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
      label: 'Promo',
      url: 'https://pizzeria.example/promo',
    });
    expect(added.ok).toBe(true);
  });

  test('renames destinations, changes the default, and disables only non-default destinations', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const added = await addDestination(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
      label: 'Secondaria',
      url: 'https://pizzeria.example/secondaria',
    });
    if (!added.ok) throw new Error('unreachable');

    expect(
      await updateDestinationSettings(ctx, {
        workspaceId,
        smartLinkId: created.value.smartLinkId,
        destinationId: created.value.destinationId,
        label: 'Menu rinominato',
        enabled: false,
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid_state' } });

    expect(
      await setDefaultDestination(ctx, {
        workspaceId,
        smartLinkId: created.value.smartLinkId,
        destinationId: added.value.destinationId,
      }),
    ).toMatchObject({ ok: true });
    expect(
      await updateDestinationSettings(ctx, {
        workspaceId,
        smartLinkId: created.value.smartLinkId,
        destinationId: created.value.destinationId,
        label: 'Menu rinominato',
        enabled: false,
      }),
    ).toMatchObject({ ok: true, value: { label: 'Menu rinominato', enabled: false } });

    const detail = await getSmartLinkDetail(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
    });
    if (!detail.ok) throw new Error('unreachable');
    expect(detail.value.defaultDestinationId).toBe(added.value.destinationId);
    expect(
      detail.value.destinations.find((item) => item.id === created.value.destinationId),
    ).toMatchObject({
      label: 'Menu rinominato',
      enabled: false,
    });
  });
});

describe('Smart Link settings', () => {
  test('updates title and IANA timezone, recompiles, and audits the mutation', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const result = await updateSmartLinkSettings(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
      title: 'Pizzeria serale',
      timezone: 'Europe/London',
    });
    expect(result).toMatchObject({
      ok: true,
      value: { title: 'Pizzeria serale', timezone: 'Europe/London' },
    });
    const detail = await getSmartLinkDetail(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
    });
    if (!detail.ok) throw new Error('unreachable');
    expect(detail.value).toMatchObject({ title: 'Pizzeria serale', timezone: 'Europe/London' });
    const audits = await handle.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.action, 'smart_link.update_settings'));
    expect(audits).toHaveLength(1);
  });

  test('rejects an invalid timezone without changing the link', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    expect(
      await updateSmartLinkSettings(ctx, {
        workspaceId,
        smartLinkId: created.value.smartLinkId,
        title: 'Titolo',
        timezone: 'Mars/Olympus',
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
  });
});

describe('schedule', () => {
  test('replaceSchedule installs weekly rules that the resolver honors', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const id = created.value.smartLinkId;
    const promo = await addDestination(ctx, {
      workspaceId,
      smartLinkId: id,
      label: 'Promo',
      url: 'https://pizzeria.example/promo',
    });
    if (!promo.ok) throw new Error('unreachable');
    await approveDestinations(id);

    const result = await replaceSchedule(ctx, {
      workspaceId,
      smartLinkId: id,
      rules: [
        {
          type: 'weekly',
          destinationId: promo.value.destinationId,
          intervals: [{ day: 6, start: '18:00', end: '23:00' }],
        },
      ],
    });
    expect(result.ok).toBe(true);
    await publishSmartLink(ctx, { workspaceId, smartLinkId: id });

    const config = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    // Saturday 20:00 local (18:00Z in July) → promo
    expect(resolveSmartLink(config!, '2026-07-18T18:00:00Z')).toMatchObject({
      url: 'https://pizzeria.example/promo',
      reason: 'weekly_rule',
    });
    // Tuesday → default
    expect(resolveSmartLink(config!, '2026-07-14T18:00:00Z')).toMatchObject({
      url: 'https://pizzeria.example/menu',
      reason: 'default',
    });
  });

  test('rejects overlapping same-priority rules and keeps the old schedule', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const id = created.value.smartLinkId;
    const promo = await addDestination(ctx, {
      workspaceId,
      smartLinkId: id,
      label: 'Promo',
      url: 'https://pizzeria.example/promo',
    });
    if (!promo.ok) throw new Error('unreachable');

    const good = await replaceSchedule(ctx, {
      workspaceId,
      smartLinkId: id,
      rules: [
        {
          type: 'weekly',
          destinationId: promo.value.destinationId,
          intervals: [{ day: 1, start: '10:00', end: '12:00' }],
        },
      ],
    });
    expect(good.ok).toBe(true);

    const bad = await replaceSchedule(ctx, {
      workspaceId,
      smartLinkId: id,
      rules: [
        {
          type: 'weekly',
          destinationId: promo.value.destinationId,
          intervals: [{ day: 1, start: '10:00', end: '12:00' }],
        },
        {
          type: 'weekly',
          destinationId: created.value.destinationId,
          intervals: [{ day: 1, start: '11:00', end: '13:00' }],
        },
      ],
    });
    expect(bad).toMatchObject({ ok: false, error: { code: 'invalid_schedule' } });

    const rules = await handle.db
      .select()
      .from(schema.routingRules)
      .where(eq(schema.routingRules.smartLinkId, id));
    expect(rules).toHaveLength(1); // the good schedule survived
  });
});

describe('manual override', () => {
  test('set and clear override are reflected in resolution', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const id = created.value.smartLinkId;
    const promo = await addDestination(ctx, {
      workspaceId,
      smartLinkId: id,
      label: 'Promo',
      url: 'https://pizzeria.example/promo',
    });
    if (!promo.ok) throw new Error('unreachable');
    await approveDestinations(id);
    await publishSmartLink(ctx, { workspaceId, smartLinkId: id });

    const set = await setManualOverride(ctx, {
      workspaceId,
      smartLinkId: id,
      destinationId: promo.value.destinationId,
      mode: 'until_disabled',
    });
    expect(set.ok).toBe(true);

    let config = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    expect(resolveSmartLink(config!, new Date().toISOString())).toMatchObject({
      url: 'https://pizzeria.example/promo',
      reason: 'manual_override',
    });

    await clearManualOverride(ctx, { workspaceId, smartLinkId: id });
    config = await findCompiledConfig(handle.db, 'pqui.it', 'pizzeria');
    expect(resolveSmartLink(config!, new Date().toISOString())).toMatchObject({
      url: 'https://pizzeria.example/menu',
    });
  });

  test('an expired until_instant override no longer appears active in detail reads', async () => {
    const created = await create();
    if (!created.ok) throw new Error('unreachable');
    const result = await setManualOverride(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
      destinationId: created.value.destinationId,
      mode: 'until_instant',
      endsAt: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(result.ok).toBe(true);
    await handle.db
      .update(schema.manualOverrides)
      .set({
        startedAt: new Date(Date.now() - 120_000),
        endsAt: new Date(Date.now() - 60_000),
      })
      .where(eq(schema.manualOverrides.smartLinkId, created.value.smartLinkId));
    await recompileSmartLink(handle.db, created.value.smartLinkId);

    const detail = await getSmartLinkDetail(ctx, {
      workspaceId,
      smartLinkId: created.value.smartLinkId,
    });
    if (!detail.ok) throw new Error('unreachable');
    expect(detail.value.manualOverride).toBeNull();
  });
});

describe('listSmartLinks', () => {
  test('returns links of the workspace with host and compiled config', async () => {
    await create();
    const rows = await listSmartLinks(ctx, { workspaceId });
    expect(rows.map((row) => row.slug).sort()).toEqual(['aperitivo', 'pizzeria']);
    const aperitivo = rows.find((row) => row.slug === 'aperitivo');
    expect(aperitivo?.hostname).toBe('pqui.it');
    expect(aperitivo?.compiledConfig).not.toBeNull();
  });
});

test('restaurant and event templates duplicate with independent pending destinations', async () => {
  for (const model of [
    {
      kind: 'ristorante',
      lunch: 'https://example.com/lunch',
      dinner: 'https://example.com/dinner',
    },
    {
      kind: 'evento',
      tickets: 'https://example.com/book',
      program: 'https://example.com/show',
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      endsAt: new Date(Date.now() + 172800000).toISOString(),
    },
  ] as const) {
    const result = await createSmartLink(ctx, {
      workspaceId,
      redirectHostId: hostId,
      slug: 'demo-' + model.kind,
      title: 'Test',
      destination: { label: 'Default', url: 'https://example.com/default' },
      model,
    });
    if (!result.ok) throw Error(result.error.message);
    const copy = await duplicateLink(ctx, {
      workspaceId,
      redirectHostId: hostId,
      smartLinkId: result.value.smartLinkId,
      slug: 'copy-' + model.kind,
    });
    if (!copy.ok) throw Error(copy.error.message);
    const detail = await getSmartLinkDetail(ctx, {
      workspaceId,
      smartLinkId: copy.value.smartLinkId,
    });
    if (!detail.ok) throw Error(detail.error.message);
    expect(detail.value.status).toBe('draft');
    expect(detail.value.destinations).toHaveLength(3);
    expect(detail.value.destinations.every((item) => item.safetyStatus === 'pending')).toBe(true);
    expect(detail.value.rules).toHaveLength(2);
    expect(
      detail.value.rules.every((rule) =>
        detail.value.destinations.some((d) => d.id === rule.destinationId),
      ),
    ).toBe(true);
  }
});
