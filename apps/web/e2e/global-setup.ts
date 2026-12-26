import { mkdir, rm } from 'node:fs/promises';
import { hashPassword } from '@puntaqui/auth';
import { createDatabase, runMigrations, schema } from '@puntaqui/db';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import { E2E_FOREIGN, E2E_FREE_REDIRECT_HOST_ID, E2E_REDIRECT_HOST_ID, E2E_USER } from './fixtures';

export default async function globalSetup(): Promise<void> {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const databaseUrl = requireTestDatabaseUrl();
  await rm('/tmp/puntaqui-test-uploads', { recursive: true, force: true });
  await mkdir('/tmp/puntaqui-test-uploads', { recursive: true });

  await runMigrations(databaseUrl);
  const handle = createDatabase(databaseUrl, { max: 2 });
  try {
    await truncateAllTables(handle.db);
    const passwordHash = await hashPassword(E2E_USER.password);

    await handle.db.insert(schema.users).values([
      {
        id: E2E_USER.id,
        email: E2E_USER.email,
        emailNormalized: E2E_USER.email,
        name: 'Invited Browser User',
        passwordHash,
        emailVerifiedAt: new Date(),
      },
      {
        id: E2E_FOREIGN.userId,
        email: 'foreign@example.test',
        emailNormalized: 'foreign@example.test',
        name: 'Foreign Workspace Owner',
        passwordHash,
        emailVerifiedAt: new Date(),
      },
    ]);

    await handle.db.insert(schema.workspaces).values([
      {
        id: E2E_USER.workspaceId,
        name: 'Browser Test Workspace',
        ownerUserId: E2E_USER.id,
        planCode: 'smart',
      },
      {
        id: E2E_FOREIGN.workspaceId,
        name: 'Foreign Test Workspace',
        ownerUserId: E2E_FOREIGN.userId,
        planCode: 'smart',
      },
    ]);

    await handle.db.insert(schema.workspaceMembers).values([
      { workspaceId: E2E_USER.workspaceId, userId: E2E_USER.id, role: 'owner' },
      { workspaceId: E2E_FOREIGN.workspaceId, userId: E2E_FOREIGN.userId, role: 'owner' },
    ]);

    await handle.db.insert(schema.redirectHosts).values([
      {
        id: E2E_REDIRECT_HOST_ID,
        hostname: 'pqui.it',
        type: 'premium_shared',
        status: 'active',
        dnsVerifiedAt: new Date(),
        tlsStatus: 'active',
      },
      {
        id: E2E_FREE_REDIRECT_HOST_ID,
        hostname: 'puntaqui.com',
        type: 'free_shared',
        status: 'active',
        dnsVerifiedAt: new Date(),
        tlsStatus: 'active',
      },
    ]);

    await handle.db.insert(schema.smartLinks).values({
      id: E2E_FOREIGN.smartLinkId,
      workspaceId: E2E_FOREIGN.workspaceId,
      redirectHostId: E2E_REDIRECT_HOST_ID,
      slug: 'foreign-link',
      title: 'Foreign link',
      status: 'draft',
    });
  } finally {
    await handle.close();
  }
}
