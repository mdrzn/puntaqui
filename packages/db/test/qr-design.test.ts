import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import { DEFAULT_QR_DESIGN } from '@puntaqui/qr';
import {
  createDatabase,
  runMigrations,
  schema,
  seedRestaurantDemo,
  type DatabaseHandle,
} from '../src/index';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import { getQrDesign, saveQrDesign, type ServiceContext } from '../src/services';

let handle: DatabaseHandle;
let ctx: ServiceContext;
let workspaceId: string;
let smartLinkId: string;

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
  smartLinkId = seeded.smartLinkId;
  ctx = { db: handle.db, actorUserId: null };
});

afterAll(async () => {
  await handle?.close();
});

describe('QR design persistence', () => {
  test('returns the default design when none is saved', async () => {
    const result = await getQrDesign(ctx, { workspaceId, smartLinkId });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.value).toEqual(DEFAULT_QR_DESIGN);
  });

  test('saves a valid design, upserts on re-save, and audits', async () => {
    const custom = { ...DEFAULT_QR_DESIGN, foreground: '#1b1813', moduleShape: 'dots' as const };
    const saved = await saveQrDesign(ctx, { workspaceId, smartLinkId, configuration: custom });
    expect(saved.ok).toBe(true);

    const roundTrip = await getQrDesign(ctx, { workspaceId, smartLinkId });
    if (!roundTrip.ok) throw new Error('unreachable');
    expect(roundTrip.value.moduleShape).toBe('dots');

    const again = await saveQrDesign(ctx, {
      workspaceId,
      smartLinkId,
      configuration: { ...custom, moduleShape: 'rounded' as const },
    });
    expect(again.ok).toBe(true);
    const rows = await handle.db
      .select()
      .from(schema.qrDesigns)
      .where(eq(schema.qrDesigns.smartLinkId, smartLinkId));
    expect(rows).toHaveLength(1);

    const audits = await handle.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.action, 'qr_design.save'));
    expect(audits).toHaveLength(2);
  });

  test('rejects low-contrast designs', async () => {
    const result = await saveQrDesign(ctx, {
      workspaceId,
      smartLinkId,
      configuration: { ...DEFAULT_QR_DESIGN, foreground: '#eeeeee' },
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_design' } });
  });

  test('rejects malformed configurations', async () => {
    const result = await saveQrDesign(ctx, {
      workspaceId,
      smartLinkId,
      configuration: { schemaVersion: 1, foreground: 'rosso' },
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_design' } });
  });

  test('a wrong workspace cannot save a design', async () => {
    const result = await saveQrDesign(ctx, {
      workspaceId: '00000000-0000-0000-0000-000000000000',
      smartLinkId,
      configuration: DEFAULT_QR_DESIGN,
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });
});
