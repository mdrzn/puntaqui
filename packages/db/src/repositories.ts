import { and, desc, eq, isNull } from 'drizzle-orm';
import { compiledSmartLinkConfigSchema, type CompiledSmartLinkConfig } from '@puntaqui/contracts';
import type { Database } from './client.js';
import { compileSmartLink } from './compile.js';
import {
  destinationVersions,
  destinations,
  manualOverrides,
  redirectHosts,
  routingRules,
  smartLinks,
  users,
  workspaces,
} from './schema.js';

/**
 * Redirect hot path: one indexed lookup by hostname + slug returning the
 * stored compiled configuration. Invalid or missing configurations resolve to
 * null so the caller can answer with a neutral page.
 */
export async function findCompiledConfig(
  db: Database,
  hostname: string,
  slug: string,
): Promise<CompiledSmartLinkConfig | null> {
  const rows = await db
    .select({ compiledConfig: smartLinks.compiledConfig })
    .from(smartLinks)
    .innerJoin(redirectHosts, eq(smartLinks.redirectHostId, redirectHosts.id))
    .innerJoin(workspaces, eq(smartLinks.workspaceId, workspaces.id))
    .innerJoin(users, eq(workspaces.ownerUserId, users.id))
    .where(
      and(
        eq(redirectHosts.hostname, hostname),
        eq(redirectHosts.status, 'active'),
        eq(workspaces.status, 'active'),
        eq(users.status, 'active'),
        isNull(smartLinks.suspendedAt),
        eq(smartLinks.slug, slug),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (row === undefined || row.compiledConfig === null) {
    return null;
  }
  const parsed = compiledSmartLinkConfigSchema.safeParse(row.compiledConfig);
  return parsed.success ? parsed.data : null;
}

/**
 * Recompile a Smart Link's redirect configuration from its rows and store it
 * on the link. Call after every change that affects resolution.
 */
export async function recompileSmartLink(
  db: Database,
  smartLinkId: string,
): Promise<CompiledSmartLinkConfig> {
  const linkRows = await db
    .select({
      id: smartLinks.id,
      status: smartLinks.status,
      timezone: smartLinks.timezone,
      defaultDestinationId: smartLinks.defaultDestinationId,
      suspendedAt: smartLinks.suspendedAt,
      workspaceStatus: workspaces.status,
      configRevision: smartLinks.configRevision,
    })
    .from(smartLinks)
    .innerJoin(workspaces, eq(smartLinks.workspaceId, workspaces.id))
    .where(eq(smartLinks.id, smartLinkId))
    .limit(1);
  const link = linkRows[0];
  if (link === undefined) {
    throw new Error(`Smart Link not found: ${smartLinkId}`);
  }

  const destinationRows = await db
    .select({
      id: destinations.id,
      label: destinations.label,
      enabled: destinations.enabled,
      versionId: destinationVersions.id,
      normalizedUrl: destinationVersions.normalizedUrl,
      safetyStatus: destinationVersions.safetyStatus,
      safetyExpiresAt: destinationVersions.safetyExpiresAt,
    })
    .from(destinations)
    .leftJoin(destinationVersions, eq(destinations.currentVersionId, destinationVersions.id))
    .where(eq(destinations.smartLinkId, smartLinkId));

  const ruleRows = await db
    .select()
    .from(routingRules)
    .where(eq(routingRules.smartLinkId, smartLinkId));

  const overrideRows = await db
    .select()
    .from(manualOverrides)
    .where(and(eq(manualOverrides.smartLinkId, smartLinkId), eq(manualOverrides.status, 'active')))
    .orderBy(desc(manualOverrides.startedAt))
    .limit(1);
  const override = overrideRows[0];

  const nextRevision = link.configRevision + 1;
  const config = compileSmartLink({
    smartLink: {
      id: link.id,
      configRevision: nextRevision,
      status: link.status,
      timezone: link.timezone,
      defaultDestinationId: link.defaultDestinationId,
      suspendedAt: link.suspendedAt,
    },
    workspaceStatus: link.workspaceStatus,
    destinations: destinationRows.map((row) => ({
      id: row.id,
      label: row.label,
      enabled: row.enabled,
      version:
        row.versionId === null || row.normalizedUrl === null || row.safetyStatus === null
          ? null
          : {
              id: row.versionId,
              normalizedUrl: row.normalizedUrl,
              safetyStatus: row.safetyStatus,
              safetyExpiresAt: row.safetyExpiresAt,
            },
    })),
    rules: ruleRows.map((row) => ({
      id: row.id,
      destinationId: row.destinationId,
      type: row.type,
      priority: row.priority,
      enabled: row.enabled,
      configuration: row.configuration,
    })),
    manualOverride:
      override === undefined
        ? null
        : {
            destinationId: override.destinationId,
            endingMode: override.endingMode,
            startedAt: override.startedAt,
            endsAt: override.endsAt,
          },
  });

  await db
    .update(smartLinks)
    .set({
      compiledConfig: config,
      configRevision: nextRevision,
      updatedAt: new Date(),
    })
    .where(eq(smartLinks.id, smartLinkId));

  return config;
}
