import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createDatabase,
  runMigrations,
  schema,
  seedRestaurantDemo,
  type DatabaseHandle,
} from '../src/index';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';

let handle: DatabaseHandle;

beforeAll(async () => {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const url = requireTestDatabaseUrl();
  await runMigrations(url);
  handle = createDatabase(url, { max: 2 });
});

beforeEach(async () => {
  await truncateAllTables(handle.db);
});

afterAll(async () => {
  await handle?.close();
});

describe('database domain constraints', () => {
  test('rejects invalid user, workspace, host, link, and job states', async () => {
    const seeded = await seedRestaurantDemo(handle.db, { trustedTestFixture: true });
    const [user] = await handle.db.select({ id: schema.users.id }).from(schema.users).limit(1);

    await expect(
      handle.db.insert(schema.users).values({
        email: 'invalid-status@example.test',
        emailNormalized: 'invalid-status@example.test',
        status: 'deleted',
      }),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
    await expect(
      handle.db.insert(schema.workspaces).values({
        name: 'Invalid',
        ownerUserId: user!.id,
        status: 'unknown',
      }),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
    await expect(
      handle.db.insert(schema.redirectHosts).values({
        hostname: 'invalid.example',
        type: 'mystery',
      }),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
    await expect(
      handle.db
        .update(schema.smartLinks)
        .set({ status: 'broken' })
        .where(eq(schema.smartLinks.id, seeded.smartLinkId)),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
    await expect(
      handle.db.insert(schema.jobs).values({ type: 'invalid', status: 'lost' }),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
  });

  test('enforces owner-only memberships in the current account model', async () => {
    const seeded = await seedRestaurantDemo(handle.db, { trustedTestFixture: true });
    const [secondUser] = await handle.db
      .insert(schema.users)
      .values({ email: 'member@example.test', emailNormalized: 'member@example.test' })
      .returning({ id: schema.users.id });
    await expect(
      handle.db.insert(schema.workspaceMembers).values({
        workspaceId: seeded.workspaceId,
        userId: secondUser!.id,
        role: 'editor',
      }),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
  });
});
