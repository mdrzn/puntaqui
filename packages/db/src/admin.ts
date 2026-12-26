import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { isPlanCode, type PlanCode } from '@puntaqui/billing';
import type { Database } from './client.js';
import { recompileSmartLink } from './repositories.js';
import {
  abuseReports,
  auditEvents,
  destinationVersions,
  destinations,
  jobs,
  redirectHosts,
  safetyChecks,
  sessions,
  smartLinks,
  users,
  workspaces,
} from './schema.js';

export interface AdminContext {
  db: Database;
  actorUserId: string | null;
}

export type AdminErrorCode = 'unauthorized' | 'not_found' | 'invalid_state';

export class AdminOperationError extends Error {
  constructor(
    public readonly code: AdminErrorCode,
    message: string,
  ) {
    super(message);
  }
}

function adminFail(code: AdminErrorCode, message: string): never {
  throw new AdminOperationError(code, message);
}

function assertUuid(value: string, entityName: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    adminFail('not_found', `${entityName} not found`);
  }
}

async function assertPlatformAdmin(db: Database, actorUserId: string | null): Promise<void> {
  if (actorUserId === null) adminFail('unauthorized', 'Authentication required');
  const [actor] = await db
    .select({ status: users.status, isPlatformAdmin: users.isPlatformAdmin })
    .from(users)
    .where(eq(users.id, actorUserId))
    .limit(1);
  if (actor?.status !== 'active' || !actor.isPlatformAdmin) {
    adminFail('unauthorized', 'Platform administrator required');
  }
}

async function adminTransaction<T>(
  ctx: AdminContext,
  body: (tx: Database) => Promise<T>,
): Promise<T> {
  return ctx.db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Database;
    await assertPlatformAdmin(tx, ctx.actorUserId);
    return body(tx);
  });
}

async function adminAudit(
  tx: Database,
  ctx: AdminContext,
  input: {
    workspaceId?: string | null;
    entityType: string;
    entityId: string;
    action: string;
    summary?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(auditEvents).values({
    actorType: 'admin',
    actorUserId: ctx.actorUserId,
    workspaceId: input.workspaceId ?? null,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    summary: input.summary ?? {},
  });
}

function searchPattern(query: string): string {
  return `%${query.trim().slice(0, 200)}%`;
}

/** Small, bounded cross-entity search for platform operations. */
export async function adminSearch(ctx: AdminContext, query: string) {
  await assertPlatformAdmin(ctx.db, ctx.actorUserId);
  const pattern = searchPattern(query);
  const matchAll = query.trim() === '';

  const [userRows, workspaceRows, linkRows, hostRows, destinationRows] = await Promise.all([
    ctx.db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        status: users.status,
        isPlatformAdmin: users.isPlatformAdmin,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(
        matchAll
          ? undefined
          : sql<boolean>`${users.email} ILIKE ${pattern} OR ${users.name} ILIKE ${pattern} OR ${users.id}::text ILIKE ${pattern}`,
      )
      .orderBy(desc(users.createdAt))
      .limit(20),
    ctx.db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        status: workspaces.status,
        planCode: workspaces.planCode,
        ownerEmail: users.email,
        createdAt: workspaces.createdAt,
      })
      .from(workspaces)
      .innerJoin(users, eq(workspaces.ownerUserId, users.id))
      .where(
        matchAll
          ? undefined
          : sql<boolean>`${workspaces.name} ILIKE ${pattern} OR ${users.email} ILIKE ${pattern} OR ${workspaces.id}::text ILIKE ${pattern}`,
      )
      .orderBy(desc(workspaces.createdAt))
      .limit(20),
    ctx.db
      .select({
        id: smartLinks.id,
        workspaceId: smartLinks.workspaceId,
        workspaceName: workspaces.name,
        title: smartLinks.title,
        slug: smartLinks.slug,
        status: smartLinks.status,
        suspendedAt: smartLinks.suspendedAt,
        hostname: redirectHosts.hostname,
        createdAt: smartLinks.createdAt,
      })
      .from(smartLinks)
      .innerJoin(workspaces, eq(smartLinks.workspaceId, workspaces.id))
      .innerJoin(redirectHosts, eq(smartLinks.redirectHostId, redirectHosts.id))
      .where(
        matchAll
          ? undefined
          : sql<boolean>`${smartLinks.title} ILIKE ${pattern} OR ${smartLinks.slug} ILIKE ${pattern} OR ${redirectHosts.hostname} ILIKE ${pattern} OR ${workspaces.name} ILIKE ${pattern} OR ${smartLinks.id}::text ILIKE ${pattern}`,
      )
      .orderBy(desc(smartLinks.createdAt))
      .limit(20),
    ctx.db
      .select({
        id: redirectHosts.id,
        hostname: redirectHosts.hostname,
        type: redirectHosts.type,
        status: redirectHosts.status,
        workspaceId: redirectHosts.workspaceId,
        createdAt: redirectHosts.createdAt,
      })
      .from(redirectHosts)
      .where(
        matchAll
          ? undefined
          : sql<boolean>`${redirectHosts.hostname} ILIKE ${pattern} OR ${redirectHosts.id}::text ILIKE ${pattern}`,
      )
      .orderBy(desc(redirectHosts.createdAt))
      .limit(20),
    ctx.db
      .select({
        id: destinations.id,
        smartLinkId: destinations.smartLinkId,
        workspaceId: smartLinks.workspaceId,
        label: destinations.label,
        enabled: destinations.enabled,
        currentVersionId: destinations.currentVersionId,
        safetyStatus: destinationVersions.safetyStatus,
        hostname: destinationVersions.hostname,
        linkSlug: smartLinks.slug,
        redirectHostname: redirectHosts.hostname,
        createdAt: destinations.createdAt,
      })
      .from(destinations)
      .innerJoin(smartLinks, eq(destinations.smartLinkId, smartLinks.id))
      .innerJoin(redirectHosts, eq(smartLinks.redirectHostId, redirectHosts.id))
      .leftJoin(destinationVersions, eq(destinations.currentVersionId, destinationVersions.id))
      .where(
        matchAll
          ? undefined
          : sql<boolean>`${destinations.label} ILIKE ${pattern} OR ${destinationVersions.hostname} ILIKE ${pattern} OR ${smartLinks.slug} ILIKE ${pattern} OR ${destinations.id}::text ILIKE ${pattern}`,
      )
      .orderBy(desc(destinations.createdAt))
      .limit(20),
  ]);

  return {
    users: userRows,
    workspaces: workspaceRows,
    smartLinks: linkRows,
    hosts: hostRows,
    destinations: destinationRows,
  };
}

export async function listAdminAbuseReports(ctx: AdminContext) {
  await assertPlatformAdmin(ctx.db, ctx.actorUserId);
  const rows = await ctx.db
    .select({
      id: abuseReports.id,
      smartLinkId: abuseReports.smartLinkId,
      reporterEmail: abuseReports.reporterEmail,
      reason: abuseReports.reason,
      details: abuseReports.details,
      status: abuseReports.status,
      createdAt: abuseReports.createdAt,
      hostname: redirectHosts.hostname,
      slug: smartLinks.slug,
    })
    .from(abuseReports)
    .leftJoin(smartLinks, eq(abuseReports.smartLinkId, smartLinks.id))
    .leftJoin(redirectHosts, eq(smartLinks.redirectHostId, redirectHosts.id))
    .where(inArray(abuseReports.status, ['open', 'reviewing']))
    .orderBy(desc(abuseReports.createdAt))
    .limit(100);
  return rows.map((row) => ({
    ...row,
    reportedUrl: row.details?.split('\n', 1)[0] ?? null,
  }));
}

export async function listAdminSafetyQueue(ctx: AdminContext) {
  await assertPlatformAdmin(ctx.db, ctx.actorUserId);
  const [jobRows, problemDestinations] = await Promise.all([
    ctx.db
      .select({
        id: jobs.id,
        status: jobs.status,
        attempts: jobs.attempts,
        maxAttempts: jobs.maxAttempts,
        runAt: jobs.runAt,
        lockedAt: jobs.lockedAt,
        lastError: jobs.lastError,
        payload: jobs.payload,
        createdAt: jobs.createdAt,
      })
      .from(jobs)
      .where(
        and(
          eq(jobs.type, 'destination.safety_check'),
          inArray(jobs.status, ['queued', 'running', 'failed']),
        ),
      )
      .orderBy(desc(jobs.createdAt))
      .limit(100),
    ctx.db
      .select({
        destinationId: destinations.id,
        destinationVersionId: destinationVersions.id,
        label: destinations.label,
        hostname: destinationVersions.hostname,
        safetyStatus: destinationVersions.safetyStatus,
        checkedAt: destinationVersions.safetyCheckedAt,
        expiresAt: destinationVersions.safetyExpiresAt,
      })
      .from(destinations)
      .innerJoin(destinationVersions, eq(destinations.currentVersionId, destinationVersions.id))
      .where(inArray(destinationVersions.safetyStatus, ['pending', 'check_failed', 'stale']))
      .orderBy(desc(destinationVersions.createdAt))
      .limit(100),
  ]);
  return { jobs: jobRows, destinations: problemDestinations };
}

export async function getAdminDestinationDetail(ctx: AdminContext, destinationId: string) {
  await assertPlatformAdmin(ctx.db, ctx.actorUserId);
  assertUuid(destinationId, 'Destination');
  const [destination] = await ctx.db
    .select({
      id: destinations.id,
      label: destinations.label,
      enabled: destinations.enabled,
      currentVersionId: destinations.currentVersionId,
      smartLinkId: smartLinks.id,
      linkTitle: smartLinks.title,
      slug: smartLinks.slug,
      hostname: redirectHosts.hostname,
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
    })
    .from(destinations)
    .innerJoin(smartLinks, eq(destinations.smartLinkId, smartLinks.id))
    .innerJoin(redirectHosts, eq(smartLinks.redirectHostId, redirectHosts.id))
    .innerJoin(workspaces, eq(smartLinks.workspaceId, workspaces.id))
    .where(eq(destinations.id, destinationId))
    .limit(1);
  if (destination === undefined) adminFail('not_found', 'Destination not found');

  const [versions, checks, [checkCount]] = await Promise.all([
    ctx.db
      .select()
      .from(destinationVersions)
      .where(eq(destinationVersions.destinationId, destinationId))
      .orderBy(desc(destinationVersions.createdAt)),
    ctx.db
      .select()
      .from(safetyChecks)
      .where(eq(safetyChecks.destinationId, destinationId))
      .orderBy(desc(safetyChecks.checkedAt))
      .limit(100),
    ctx.db
      .select({ total: sql<number>`count(*)::int` })
      .from(safetyChecks)
      .where(eq(safetyChecks.destinationId, destinationId)),
  ]);
  return { destination, versions, checks, checksTotal: checkCount?.total ?? 0 };
}

export type AdminEntityType = 'user' | 'workspace' | 'smart_link' | 'host';

/** Change a workspace subscription manually until billing automation is connected. */
export async function setAdminWorkspacePlan(
  ctx: AdminContext,
  input: { workspaceId: string; planCode: PlanCode },
): Promise<{ previousPlanCode: string; planCode: PlanCode }> {
  return adminTransaction(ctx, async (tx) => {
    assertUuid(input.workspaceId, 'Workspace');
    if (!isPlanCode(input.planCode)) adminFail('invalid_state', 'Unknown plan');
    const [target] = await tx
      .select({ id: workspaces.id, planCode: workspaces.planCode })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .limit(1);
    if (target === undefined) adminFail('not_found', 'Workspace not found');

    if (target.planCode !== input.planCode) {
      await tx
        .update(workspaces)
        .set({ planCode: input.planCode, updatedAt: new Date() })
        .where(eq(workspaces.id, target.id));
      await adminAudit(tx, ctx, {
        workspaceId: target.id,
        entityType: 'workspace',
        entityId: target.id,
        action: 'admin.workspace.plan_change',
        summary: { previousPlanCode: target.planCode, planCode: input.planCode },
      });
    }

    return { previousPlanCode: target.planCode, planCode: input.planCode };
  });
}

/** Suspend/restore a resolution-bearing entity and audit the exact transition. */
export async function setAdminEntitySuspension(
  ctx: AdminContext,
  input: { entityType: AdminEntityType; entityId: string; suspended: boolean },
): Promise<void> {
  await adminTransaction(ctx, async (tx) => {
    assertUuid(input.entityId, 'Entity');
    if (input.entityType === 'user') {
      if (input.entityId === ctx.actorUserId && input.suspended) {
        adminFail('invalid_state', 'An administrator cannot suspend their own account');
      }
      const [target] = await tx
        .select({ id: users.id, status: users.status })
        .from(users)
        .where(eq(users.id, input.entityId))
        .limit(1);
      if (target === undefined) adminFail('not_found', 'User not found');
      const status = input.suspended ? 'suspended' : 'active';
      await tx.update(users).set({ status, updatedAt: new Date() }).where(eq(users.id, target.id));
      if (input.suspended) await tx.delete(sessions).where(eq(sessions.userId, target.id));
      const ownedLinks = await tx
        .select({ id: smartLinks.id })
        .from(smartLinks)
        .innerJoin(workspaces, eq(smartLinks.workspaceId, workspaces.id))
        .where(eq(workspaces.ownerUserId, target.id));
      for (const link of ownedLinks) await recompileSmartLink(tx, link.id);
      await adminAudit(tx, ctx, {
        entityType: 'user',
        entityId: target.id,
        action: input.suspended ? 'admin.user.suspend' : 'admin.user.restore',
        summary: { previousStatus: target.status, status },
      });
      return;
    }

    if (input.entityType === 'workspace') {
      const [target] = await tx
        .select({ id: workspaces.id, status: workspaces.status })
        .from(workspaces)
        .where(eq(workspaces.id, input.entityId))
        .limit(1);
      if (target === undefined) adminFail('not_found', 'Workspace not found');
      const status = input.suspended ? 'suspended' : 'active';
      await tx
        .update(workspaces)
        .set({ status, updatedAt: new Date() })
        .where(eq(workspaces.id, target.id));
      const links = await tx
        .select({ id: smartLinks.id })
        .from(smartLinks)
        .where(eq(smartLinks.workspaceId, target.id));
      for (const link of links) await recompileSmartLink(tx, link.id);
      await adminAudit(tx, ctx, {
        workspaceId: target.id,
        entityType: 'workspace',
        entityId: target.id,
        action: input.suspended ? 'admin.workspace.suspend' : 'admin.workspace.restore',
        summary: { previousStatus: target.status, status },
      });
      return;
    }

    if (input.entityType === 'smart_link') {
      const [target] = await tx
        .select({
          id: smartLinks.id,
          workspaceId: smartLinks.workspaceId,
          suspendedAt: smartLinks.suspendedAt,
        })
        .from(smartLinks)
        .where(eq(smartLinks.id, input.entityId))
        .limit(1);
      if (target === undefined) adminFail('not_found', 'Smart Link not found');
      const suspendedAt = input.suspended ? new Date() : null;
      await tx
        .update(smartLinks)
        .set({ suspendedAt, updatedAt: new Date() })
        .where(eq(smartLinks.id, target.id));
      await recompileSmartLink(tx, target.id);
      await adminAudit(tx, ctx, {
        workspaceId: target.workspaceId,
        entityType: 'smart_link',
        entityId: target.id,
        action: input.suspended ? 'admin.smart_link.suspend' : 'admin.smart_link.restore',
        summary: { wasSuspended: target.suspendedAt !== null, suspended: input.suspended },
      });
      return;
    }

    const [target] = await tx
      .select({
        id: redirectHosts.id,
        workspaceId: redirectHosts.workspaceId,
        status: redirectHosts.status,
      })
      .from(redirectHosts)
      .where(eq(redirectHosts.id, input.entityId))
      .limit(1);
    if (target === undefined) adminFail('not_found', 'Redirect host not found');
    if (target.status === 'disabled')
      adminFail('invalid_state', 'A disabled host is not suspended');
    const status = input.suspended ? 'suspended' : 'active';
    await tx
      .update(redirectHosts)
      .set({ status, updatedAt: new Date() })
      .where(eq(redirectHosts.id, target.id));
    const links = await tx
      .select({ id: smartLinks.id })
      .from(smartLinks)
      .where(eq(smartLinks.redirectHostId, target.id));
    for (const link of links) await recompileSmartLink(tx, link.id);
    await adminAudit(tx, ctx, {
      workspaceId: target.workspaceId,
      entityType: 'redirect_host',
      entityId: target.id,
      action: input.suspended ? 'admin.redirect_host.suspend' : 'admin.redirect_host.restore',
      summary: { previousStatus: target.status, status },
    });
  });
}

export type AbuseReportStatus = 'reviewing' | 'resolved' | 'dismissed';

export async function setAdminAbuseReportStatus(
  ctx: AdminContext,
  input: { reportId: string; status: AbuseReportStatus },
): Promise<void> {
  await adminTransaction(ctx, async (tx) => {
    assertUuid(input.reportId, 'Abuse report');
    const [target] = await tx
      .select({
        id: abuseReports.id,
        status: abuseReports.status,
        smartLinkId: abuseReports.smartLinkId,
        workspaceId: smartLinks.workspaceId,
      })
      .from(abuseReports)
      .leftJoin(smartLinks, eq(abuseReports.smartLinkId, smartLinks.id))
      .where(eq(abuseReports.id, input.reportId))
      .limit(1);
    if (target === undefined) adminFail('not_found', 'Abuse report not found');
    const final = input.status === 'resolved' || input.status === 'dismissed';
    await tx
      .update(abuseReports)
      .set({
        status: input.status,
        resolvedAt: final ? new Date() : null,
        resolvedByUserId: final ? ctx.actorUserId : null,
      })
      .where(eq(abuseReports.id, target.id));
    await adminAudit(tx, ctx, {
      workspaceId: target.workspaceId,
      entityType: 'abuse_report',
      entityId: target.id,
      action: `admin.abuse_report.${input.status}`,
      summary: { previousStatus: target.status, status: input.status },
    });
  });
}

export async function triggerAdminDestinationRecheck(
  ctx: AdminContext,
  destinationId: string,
): Promise<{ queued: boolean }> {
  return adminTransaction(ctx, async (tx) => {
    assertUuid(destinationId, 'Destination');
    const [target] = await tx
      .select({
        id: destinations.id,
        currentVersionId: destinations.currentVersionId,
        workspaceId: smartLinks.workspaceId,
      })
      .from(destinations)
      .innerJoin(smartLinks, eq(destinations.smartLinkId, smartLinks.id))
      .where(eq(destinations.id, destinationId))
      .limit(1);
    if (target === undefined || target.currentVersionId === null) {
      adminFail('not_found', 'Destination or current version not found');
    }
    const inserted = await tx
      .insert(jobs)
      .values({
        type: 'destination.safety_check',
        payload: {
          destinationId: target.id,
          destinationVersionId: target.currentVersionId,
        },
        deduplicationKey: `safety:${target.currentVersionId}`,
        maxAttempts: 1,
      })
      .onConflictDoNothing()
      .returning({ id: jobs.id });
    await adminAudit(tx, ctx, {
      workspaceId: target.workspaceId,
      entityType: 'destination',
      entityId: target.id,
      action: 'admin.destination.recheck',
      summary: { destinationVersionId: target.currentVersionId, queued: inserted.length > 0 },
    });
    return { queued: inserted.length > 0 };
  });
}
