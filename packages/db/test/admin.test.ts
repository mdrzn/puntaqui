import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import {
  AdminOperationError,
  adminSearch,
  createDatabase,
  findCompiledConfig,
  getAdminDestinationDetail,
  listAdminAbuseReports,
  listAdminSafetyQueue,
  runMigrations,
  schema,
  seedRestaurantDemo,
  setAdminAbuseReportStatus,
  setAdminEntitySuspension,
  setAdminWorkspacePlan,
  triggerAdminDestinationRecheck,
  type AdminContext,
  type DatabaseHandle,
  type SeedResult,
} from '../src/index';

let handle: DatabaseHandle;
let seeded: SeedResult;
let ctx: AdminContext;
let ownerUserId: string;

beforeAll(async () => {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const url = requireTestDatabaseUrl();
  await runMigrations(url);
  handle = createDatabase(url, { max: 4 });
});

beforeEach(async () => {
  await truncateAllTables(handle.db);
  seeded = await seedRestaurantDemo(handle.db, { trustedTestFixture: true });
  const [owner] = await handle.db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.emailNormalized, 'demo@example.org'))
    .limit(1);
  if (owner === undefined) throw new Error('missing seed owner');
  ownerUserId = owner.id;
  const [operator] = await handle.db
    .insert(schema.users)
    .values({
      email: 'operator@example.org',
      emailNormalized: 'operator@example.org',
      name: 'Platform operator',
      emailVerifiedAt: new Date(),
      isPlatformAdmin: true,
    })
    .returning({ id: schema.users.id });
  if (operator === undefined) throw new Error('missing test operator');
  ctx = { db: handle.db, actorUserId: operator.id };
});

afterAll(async () => {
  await handle?.close();
});

async function firstDestination() {
  const [row] = await handle.db
    .select({ id: schema.destinations.id, versionId: schema.destinations.currentVersionId })
    .from(schema.destinations)
    .where(eq(schema.destinations.smartLinkId, seeded.smartLinkId))
    .limit(1);
  if (row === undefined || row.versionId === null) throw new Error('missing destination fixture');
  return row;
}

describe('platform-admin authorization', () => {
  test('every admin read and mutation rejects an authenticated non-admin', async () => {
    const [nonAdmin] = await handle.db
      .insert(schema.users)
      .values({ email: 'member@example.it', emailNormalized: 'member@example.it' })
      .returning({ id: schema.users.id });
    if (nonAdmin === undefined) throw new Error('missing non-admin');
    const unauthorized = { db: handle.db, actorUserId: nonAdmin.id };
    const destination = await firstDestination();
    const [report] = await handle.db
      .insert(schema.abuseReports)
      .values({ smartLinkId: seeded.smartLinkId, reason: 'phishing', details: 'https://pqui.it/x' })
      .returning({ id: schema.abuseReports.id });
    if (report === undefined) throw new Error('missing report');

    const operations = [
      () => adminSearch(unauthorized, ''),
      () => listAdminAbuseReports(unauthorized),
      () => listAdminSafetyQueue(unauthorized),
      () => getAdminDestinationDetail(unauthorized, destination.id),
      () =>
        setAdminEntitySuspension(unauthorized, {
          entityType: 'workspace',
          entityId: seeded.workspaceId,
          suspended: true,
        }),
      () =>
        setAdminAbuseReportStatus(unauthorized, {
          reportId: report.id,
          status: 'reviewing',
        }),
      () => triggerAdminDestinationRecheck(unauthorized, destination.id),
      () =>
        setAdminWorkspacePlan(unauthorized, {
          workspaceId: seeded.workspaceId,
          planCode: 'smart',
        }),
    ];
    for (const operation of operations) {
      await expect(operation()).rejects.toMatchObject({ code: 'unauthorized' });
    }
  });

  test('forbids an administrator from suspending their own account', async () => {
    await expect(
      setAdminEntitySuspension(ctx, {
        entityType: 'user',
        entityId: ctx.actorUserId!,
        suspended: true,
      }),
    ).rejects.toEqual(
      expect.objectContaining<Partial<AdminOperationError>>({ code: 'invalid_state' }),
    );
  });

  test('rejects malformed entity identifiers without reaching PostgreSQL casts', async () => {
    await expect(getAdminDestinationDetail(ctx, 'not-a-uuid')).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      setAdminEntitySuspension(ctx, {
        entityType: 'workspace',
        entityId: 'not-a-uuid',
        suspended: true,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('admin reads', () => {
  test('searches every required entity and shows destination history and decisions', async () => {
    const destination = await firstDestination();
    await handle.db.insert(schema.safetyChecks).values({
      destinationId: destination.id,
      destinationVersionId: destination.versionId,
      provider: 'test-provider',
      status: 'safe',
      checkedUrlHash: 'hash',
      checkedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const all = await adminSearch(ctx, '');
    expect(all.users.length).toBeGreaterThan(0);
    expect(all.workspaces).toHaveLength(1);
    expect(all.smartLinks).toHaveLength(1);
    expect(all.hosts).toHaveLength(2);
    expect(all.destinations).toHaveLength(5);
    const match = await adminSearch(ctx, 'aperitivo');
    expect(match.smartLinks[0]).toMatchObject({ id: seeded.smartLinkId });

    const detail = await getAdminDestinationDetail(ctx, destination.id);
    expect(detail.destination.id).toBe(destination.id);
    expect(detail.versions).toHaveLength(1);
    expect(detail.checks).toHaveLength(1);
    expect(detail.checks[0]).toMatchObject({ provider: 'test-provider', status: 'safe' });
  });

  test('shows open abuse reports, reported URLs, jobs, and pending/stale/failed decisions', async () => {
    const destination = await firstDestination();
    await handle.db.insert(schema.abuseReports).values({
      smartLinkId: seeded.smartLinkId,
      reporterEmail: 'reporter@example.it',
      reason: 'phishing',
      details: 'https://pqui.it/aperitivo\n\nSuspicious page',
    });
    await handle.db
      .update(schema.destinationVersions)
      .set({ safetyStatus: 'stale', safetyExpiresAt: new Date() })
      .where(eq(schema.destinationVersions.id, destination.versionId));
    await handle.db.insert(schema.jobs).values({
      type: 'destination.safety_check',
      payload: { destinationId: destination.id, destinationVersionId: destination.versionId },
      status: 'failed',
      lastError: 'provider unavailable',
      attempts: 5,
      maxAttempts: 5,
    });

    const reports = await listAdminAbuseReports(ctx);
    expect(reports[0]).toMatchObject({
      reportedUrl: 'https://pqui.it/aperitivo',
      status: 'open',
    });
    const queue = await listAdminSafetyQueue(ctx);
    expect(queue.jobs[0]).toMatchObject({ status: 'failed' });
    expect(queue.destinations[0]).toMatchObject({
      destinationId: destination.id,
      safetyStatus: 'stale',
    });
  });
});

describe('admin mutations', () => {
  test('changes workspace plans and audits only real transitions', async () => {
    expect(
      await setAdminWorkspacePlan(ctx, {
        workspaceId: seeded.workspaceId,
        planCode: 'gratis',
      }),
    ).toEqual({ previousPlanCode: 'smart', planCode: 'gratis' });
    await setAdminWorkspacePlan(ctx, {
      workspaceId: seeded.workspaceId,
      planCode: 'gratis',
    });

    const [workspace] = await handle.db
      .select({ planCode: schema.workspaces.planCode })
      .from(schema.workspaces)
      .where(eq(schema.workspaces.id, seeded.workspaceId));
    expect(workspace?.planCode).toBe('gratis');
    const audits = await handle.db
      .select({ action: schema.auditEvents.action, summary: schema.auditEvents.summary })
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.actorUserId, ctx.actorUserId!));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'admin.workspace.plan_change',
      summary: { previousPlanCode: 'smart', planCode: 'gratis' },
    });
  });

  test('user suspension invalidates sessions and resolution, then restores resolution', async () => {
    await handle.db.insert(schema.sessions).values({
      tokenHash: 'owner-session',
      userId: ownerUserId,
      expiresAt: new Date(Date.now() + 60_000),
    });
    expect(await findCompiledConfig(handle.db, 'pqui.it', seeded.slug)).not.toBeNull();
    await setAdminEntitySuspension(ctx, {
      entityType: 'user',
      entityId: ownerUserId,
      suspended: true,
    });
    expect(await findCompiledConfig(handle.db, 'pqui.it', seeded.slug)).toBeNull();
    expect(
      await handle.db.select().from(schema.sessions).where(eq(schema.sessions.userId, ownerUserId)),
    ).toHaveLength(0);

    await setAdminEntitySuspension(ctx, {
      entityType: 'user',
      entityId: ownerUserId,
      suspended: false,
    });
    expect(await findCompiledConfig(handle.db, 'pqui.it', seeded.slug)).not.toBeNull();
  });

  test('workspace, host, and link suspension all stop resolution and recompile', async () => {
    const [before] = await handle.db
      .select({ revision: schema.smartLinks.configRevision })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.id, seeded.smartLinkId));

    const transitions = [
      { entityType: 'workspace' as const, entityId: seeded.workspaceId },
      { entityType: 'host' as const, entityId: seeded.premiumHostId },
      { entityType: 'smart_link' as const, entityId: seeded.smartLinkId },
    ];
    for (const transition of transitions) {
      await setAdminEntitySuspension(ctx, { ...transition, suspended: true });
      expect(await findCompiledConfig(handle.db, 'pqui.it', seeded.slug)).toBeNull();
      await setAdminEntitySuspension(ctx, { ...transition, suspended: false });
      expect(await findCompiledConfig(handle.db, 'pqui.it', seeded.slug)).not.toBeNull();
    }

    const [after] = await handle.db
      .select({ revision: schema.smartLinks.configRevision })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.id, seeded.smartLinkId));
    expect(after!.revision).toBeGreaterThan(before!.revision);
    const audits = await handle.db
      .select({ action: schema.auditEvents.action, actorType: schema.auditEvents.actorType })
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.actorUserId, ctx.actorUserId!));
    expect(audits).toHaveLength(6);
    expect(new Set(audits.map((audit) => audit.actorType))).toEqual(new Set(['admin']));
  });

  test('triages abuse and queues destination rechecks idempotently with audits', async () => {
    const destination = await firstDestination();
    const [report] = await handle.db
      .insert(schema.abuseReports)
      .values({
        smartLinkId: seeded.smartLinkId,
        reason: 'malware',
        details: 'https://pqui.it/aperitivo',
      })
      .returning({ id: schema.abuseReports.id });
    if (report === undefined) throw new Error('missing report');

    await setAdminAbuseReportStatus(ctx, { reportId: report.id, status: 'reviewing' });
    await setAdminAbuseReportStatus(ctx, { reportId: report.id, status: 'resolved' });
    const [resolved] = await handle.db
      .select()
      .from(schema.abuseReports)
      .where(eq(schema.abuseReports.id, report.id));
    expect(resolved).toMatchObject({ status: 'resolved', resolvedByUserId: ctx.actorUserId });
    expect(resolved!.resolvedAt).not.toBeNull();

    expect(await triggerAdminDestinationRecheck(ctx, destination.id)).toEqual({ queued: true });
    expect(await triggerAdminDestinationRecheck(ctx, destination.id)).toEqual({ queued: false });
    const safetyJobs = await handle.db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.type, 'destination.safety_check'));
    expect(safetyJobs).toHaveLength(1);
    const audits = await handle.db
      .select({ action: schema.auditEvents.action })
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.actorUserId, ctx.actorUserId!));
    expect(audits.map((audit) => audit.action)).toEqual(
      expect.arrayContaining([
        'admin.abuse_report.reviewing',
        'admin.abuse_report.resolved',
        'admin.destination.recheck',
      ]),
    );
  });
});
