import { and, eq, inArray } from 'drizzle-orm';
import { loadDotEnvFile, loadEnv } from '@puntaqui/config';
import { createDatabase } from './client.js';
import { recompileSmartLink } from './repositories.js';
import {
  auditEvents,
  destinationVersions,
  destinations,
  jobs,
  smartLinks,
  users,
  workspaceMembers,
} from './schema.js';

const LEGACY_DEMO_HOSTS = ['ristorante-demo.example', 'trattoria.example'];
const DEMO_BASE_URL = 'https://puntaqui.it/esempio/ristorante';

function safeDemoPath(rawUrl: string): string {
  const segments = new URL(rawUrl).pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(decodeURIComponent(segment)));
  return segments.length > 0 ? segments.join('/') : 'menu';
}

loadDotEnvFile('../../.env');
const env = loadEnv({ requireDatabase: true });
if (env.databaseUrl === undefined) throw new Error('DATABASE_URL missing');

const apply = process.argv.includes('--apply');
const handle = createDatabase(env.databaseUrl, { max: 2 });

try {
  const rows = await handle.db
    .select({
      destinationId: destinations.id,
      currentVersionId: destinationVersions.id,
      originalUrl: destinationVersions.originalUrl,
      smartLinkId: smartLinks.id,
      workspaceId: smartLinks.workspaceId,
      actorUserId: users.id,
    })
    .from(destinations)
    .innerJoin(destinationVersions, eq(destinationVersions.id, destinations.currentVersionId))
    .innerJoin(smartLinks, eq(smartLinks.id, destinations.smartLinkId))
    .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, smartLinks.workspaceId))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(users.isPlatformAdmin, true),
        eq(workspaceMembers.role, 'owner'),
        inArray(destinationVersions.hostname, LEGACY_DEMO_HOSTS),
      ),
    );

  const repairs = rows.map((row) => ({
    ...row,
    targetUrl: `${DEMO_BASE_URL}/${safeDemoPath(row.originalUrl)}`,
  }));

  if (!apply) {
    console.log(`Dry run: ${repairs.length} platform-admin demo destinations require repair.`);
    for (const repair of repairs) {
      console.log(`${repair.originalUrl} -> ${repair.targetUrl}`);
    }
    console.log('Run again with --apply to create new immutable versions and queue safety checks.');
  } else if (repairs.length === 0) {
    console.log('No legacy platform-admin demo destinations require repair.');
  } else {
    await handle.db.transaction(async (tx) => {
      const changedLinks = new Set<string>();
      for (const repair of repairs) {
        const [version] = await tx
          .insert(destinationVersions)
          .values({
            destinationId: repair.destinationId,
            originalUrl: repair.targetUrl,
            normalizedUrl: repair.targetUrl,
            hostname: 'puntaqui.it',
            safetyStatus: 'pending',
          })
          .returning({ id: destinationVersions.id });
        if (version === undefined) throw new Error('Demo repair version insert failed');

        await tx
          .update(destinations)
          .set({ currentVersionId: version.id, updatedAt: new Date() })
          .where(eq(destinations.id, repair.destinationId));
        await tx.insert(jobs).values({
          type: 'destination.safety_check',
          payload: {
            destinationId: repair.destinationId,
            destinationVersionId: version.id,
          },
          deduplicationKey: `safety:${version.id}`,
          maxAttempts: 1,
        });
        await tx.insert(auditEvents).values({
          actorType: 'system',
          actorUserId: repair.actorUserId,
          workspaceId: repair.workspaceId,
          entityType: 'destination',
          entityId: repair.destinationId,
          action: 'seed.demo_destination_repaired',
          summary: {
            previousVersionId: repair.currentVersionId,
            replacementVersionId: version.id,
            targetUrl: repair.targetUrl,
          },
        });
        changedLinks.add(repair.smartLinkId);
      }

      for (const smartLinkId of changedLinks) {
        await recompileSmartLink(tx as unknown as typeof handle.db, smartLinkId);
      }
    });
    console.log(`Repaired ${repairs.length} platform-admin demo destinations.`);
  }
} finally {
  await handle.close();
}
