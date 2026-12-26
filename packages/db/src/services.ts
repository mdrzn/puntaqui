import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { entitlementsFor, type PlanEntitlements } from '@puntaqui/billing';
import { validateSlug, type CompiledSmartLinkConfig, type OverrideMode } from '@puntaqui/contracts';
import { checkDestinationUrl } from '@puntaqui/security';
import { isManualOverrideActive, validateRules } from '@puntaqui/rules';
import { ANALYTICS_TIMEZONE, romeDay } from '@puntaqui/analytics';
import {
  DEFAULT_QR_DESIGN,
  qrDesignSchema,
  renderQrSvg,
  validateQrDesign,
  verifyQrRender,
  type QrDesign,
} from '@puntaqui/qr';
import type { Database } from './client.js';
import { recompileSmartLink } from './repositories.js';
import { hasNewDestinationCapacity } from './safety-budget.js';
import {
  auditEvents,
  destinationVersions,
  destinations,
  jobs,
  manualOverrides,
  qrDesigns,
  redirectHosts,
  routingRules,
  smartLinks,
  users,
  workspaces,
} from './schema.js';

export interface ServiceContext {
  db: Database;
  actorUserId: string | null;
}

export type ServiceErrorCode =
  | 'invalid_slug'
  | 'slug_taken'
  | 'invalid_url'
  | 'invalid_schedule'
  | 'invalid_design'
  | 'invalid_state'
  | 'invalid_input'
  | 'feature_unavailable'
  | 'limit_reached'
  | 'capacity_reached'
  | 'not_found';

export interface ServiceError {
  code: ServiceErrorCode;
  message: string;
}

export type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: ServiceError };

class ServiceFailure extends Error {
  constructor(public readonly serviceError: ServiceError) {
    super(serviceError.message);
  }
}

function fail(code: ServiceErrorCode, message: string): never {
  throw new ServiceFailure({ code, message });
}

/**
 * Run a mutation inside a transaction and map domain failures to typed
 * results. A thrown ServiceFailure rolls the transaction back.
 */
async function run<T>(
  ctx: ServiceContext,
  body: (tx: Database) => Promise<T>,
): Promise<ServiceResult<T>> {
  try {
    const value = await ctx.db.transaction(async (tx) => body(tx as unknown as Database));
    return { ok: true, value };
  } catch (error) {
    if (error instanceof ServiceFailure) {
      return { ok: false, error: error.serviceError };
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: string }).code === '23505'
    ) {
      const constraint = (error as { constraint?: string }).constraint;
      if (constraint !== 'smart_links_host_slug') {
        return {
          ok: false,
          error: { code: 'invalid_state', message: 'Operazione concorrente non consentita' },
        };
      }
      return {
        ok: false,
        error: { code: 'slug_taken', message: 'Slug già in uso su questo dominio' },
      };
    }
    throw error;
  }
}

async function audit(
  tx: Database,
  ctx: ServiceContext,
  workspaceId: string,
  entityId: string,
  action: string,
  summary: Record<string, unknown> = {},
): Promise<void> {
  await tx.insert(auditEvents).values({
    actorType: ctx.actorUserId === null ? 'system' : 'user',
    actorUserId: ctx.actorUserId,
    workspaceId,
    entityType: 'smart_link',
    entityId,
    action,
    summary,
  });
}

async function getOwnedLink(
  tx: Database,
  workspaceId: string,
  smartLinkId: string,
): Promise<typeof smartLinks.$inferSelect> {
  const rows = await tx
    .select()
    .from(smartLinks)
    .where(and(eq(smartLinks.id, smartLinkId), eq(smartLinks.workspaceId, workspaceId)))
    .limit(1);
  const row = rows[0];
  if (row === undefined) {
    fail('not_found', 'Smart Link non trovato');
  }
  const [workspace] = await tx
    .select({ status: workspaces.status })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (workspace?.status === 'suspended') {
    fail('invalid_state', 'Workspace sospeso');
  }
  return row;
}

function assertNotArchived(link: typeof smartLinks.$inferSelect): void {
  if (link.status === 'archived') {
    fail('invalid_state', 'Uno Smart Link archiviato non può essere modificato');
  }
}

function requiredText(value: string, maximum: number, fieldName: string): string {
  const normalized = value.trim();
  if (normalized.length === 0 || normalized.length > maximum) {
    fail('invalid_input', `${fieldName} deve contenere da 1 a ${maximum} caratteri`);
  }
  return normalized;
}

function validTimezone(value: string): string {
  const timezone = value.trim();
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  } catch {
    fail('invalid_input', 'Fuso orario non valido');
  }
  return timezone;
}

async function getWorkspaceEntitlements(
  tx: Database,
  workspaceId: string,
): Promise<{ status: string; planCode: string; entitlements: PlanEntitlements }> {
  const [workspace] = await tx
    .select({ status: workspaces.status, planCode: workspaces.planCode })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (workspace === undefined) fail('not_found', 'Workspace non trovato');
  return { ...workspace, entitlements: entitlementsFor(workspace.planCode) };
}

/**
 * Insert a destination with its first immutable version.
 *
 * Every customer destination begins pending and receives a transactionally
 * queued background safety check. It is never trusted from syntax alone.
 */
async function insertDestination(
  tx: Database,
  smartLinkId: string,
  label: string,
  url: string,
): Promise<{ destinationId: string; versionId: string }> {
  const destinationLabel = requiredText(label, 120, "L'etichetta");
  const check = checkDestinationUrl(url);
  if (!check.ok) {
    fail('invalid_url', `URL di destinazione non valido (${check.reason})`);
  }
  const [destination] = await tx
    .insert(destinations)
    .values({ smartLinkId, label: destinationLabel })
    .returning({ id: destinations.id });
  if (destination === undefined) fail('invalid_input', 'Creazione destinazione fallita');
  const [version] = await tx
    .insert(destinationVersions)
    .values({
      destinationId: destination.id,
      originalUrl: url,
      normalizedUrl: check.normalizedUrl,
      hostname: check.hostname,
      safetyStatus: 'pending',
    })
    .returning({ id: destinationVersions.id });
  if (version === undefined) fail('invalid_input', 'Creazione versione fallita');
  await tx
    .update(destinations)
    .set({ currentVersionId: version.id })
    .where(eq(destinations.id, destination.id));
  await enqueueSafetyCheck(tx, destination.id, version.id);
  return { destinationId: destination.id, versionId: version.id };
}

async function enqueueSafetyCheck(
  tx: Database,
  destinationId: string,
  destinationVersionId: string,
): Promise<void> {
  await tx
    .insert(jobs)
    .values({
      type: 'destination.safety_check',
      payload: { destinationId, destinationVersionId },
      deduplicationKey: `safety:${destinationVersionId}`,
      maxAttempts: 1,
    })
    .onConflictDoNothing();
}

async function assertRequiredDestinationsSafe(
  tx: Database,
  link: typeof smartLinks.$inferSelect,
): Promise<void> {
  const required = new Set<string>();
  if (link.defaultDestinationId !== null) required.add(link.defaultDestinationId);
  const rules = await tx
    .select({ destinationId: routingRules.destinationId })
    .from(routingRules)
    .where(and(eq(routingRules.smartLinkId, link.id), eq(routingRules.enabled, true)));
  for (const rule of rules) required.add(rule.destinationId);
  const overrides = await tx
    .select({ destinationId: manualOverrides.destinationId })
    .from(manualOverrides)
    .where(and(eq(manualOverrides.smartLinkId, link.id), eq(manualOverrides.status, 'active')));
  for (const override of overrides) required.add(override.destinationId);
  if (required.size === 0) fail('invalid_state', 'Serve una destinazione sicura');

  const rows = await tx
    .select({
      destinationId: destinations.id,
      enabled: destinations.enabled,
      safetyStatus: destinationVersions.safetyStatus,
      safetyExpiresAt: destinationVersions.safetyExpiresAt,
    })
    .from(destinations)
    .leftJoin(destinationVersions, eq(destinations.currentVersionId, destinationVersions.id))
    .where(and(eq(destinations.smartLinkId, link.id), inArray(destinations.id, [...required])));
  const now = Date.now();
  const byId = new Map(rows.map((row) => [row.destinationId, row]));
  for (const destinationId of required) {
    const row = byId.get(destinationId);
    if (row === undefined) fail('invalid_state', 'Destinazione richiesta non trovata');
    // Disabled scheduled/override destinations are skipped by the resolver;
    // the default is always required regardless of its flag.
    if (!row.enabled && destinationId !== link.defaultDestinationId) continue;
    if (
      row.safetyStatus !== 'safe' ||
      row.safetyExpiresAt === null ||
      row.safetyExpiresAt.getTime() <= now
    ) {
      fail('invalid_state', 'Controllo di sicurezza destinazioni in attesa o non valido');
    }
  }
}

// --- Smart Link CRUD --------------------------------------------------------

export interface CreateSmartLinkInput {
  workspaceId: string;
  redirectHostId: string;
  slug: string;
  title: string;
  timezone?: string;
  destination: { label: string; url: string };
  qrDesign?: unknown;
  model?:
    | { kind: 'ristorante'; lunch: string; dinner: string }
    | { kind: 'evento'; tickets: string; program: string; startsAt: string; endsAt: string };
}

export async function createSmartLink(
  ctx: ServiceContext,
  input: CreateSmartLinkInput,
): Promise<ServiceResult<{ smartLinkId: string; destinationId: string }>> {
  return run(ctx, async (tx) => {
    const slug = input.slug.toLowerCase();
    // Serialize account limits, including concurrent requests from multiple tabs.
    await tx.execute(sql`SELECT id FROM workspaces WHERE id = ${input.workspaceId} FOR UPDATE`);
    if (!(await hasNewDestinationCapacity(tx)))
      fail('capacity_reached', 'Nuove creazioni temporaneamente sospese');
    const title = requiredText(input.title, 200, 'Il titolo');
    const destinationLabel = requiredText(input.destination.label, 120, "L'etichetta");
    const timezone = validTimezone(input.timezone ?? 'Europe/Rome');
    const workspace = await getWorkspaceEntitlements(tx, input.workspaceId);
    if (workspace.status !== 'active') fail('invalid_state', 'Workspace non attivo');
    const [managedCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(smartLinks)
      .where(and(eq(smartLinks.workspaceId, input.workspaceId), ne(smartLinks.status, 'archived')));
    if ((managedCount?.count ?? 0) >= workspace.entitlements.maxManagedLinks) {
      fail(
        'limit_reached',
        `Il limite di utilizzo è ${workspace.entitlements.maxManagedLinks} Smart Link non archiviati`,
      );
    }
    const slugCheck = validateSlug(slug);
    if (!slugCheck.ok) {
      fail(
        'invalid_slug',
        slugCheck.reason === 'reserved' ? 'Slug riservato' : 'Formato slug non valido',
      );
    }

    const hostRows = await tx
      .select()
      .from(redirectHosts)
      .where(eq(redirectHosts.id, input.redirectHostId))
      .limit(1);
    const host = hostRows[0];
    if (
      host === undefined ||
      host.status !== 'active' ||
      !['free_shared', 'premium_shared'].includes(host.type) ||
      (host.workspaceId !== null && host.workspaceId !== input.workspaceId)
    ) {
      fail('not_found', 'Dominio di redirect non trovato');
    }

    const taken = await tx
      .select({ id: smartLinks.id })
      .from(smartLinks)
      .where(and(eq(smartLinks.redirectHostId, input.redirectHostId), eq(smartLinks.slug, slug)))
      .limit(1);
    if (taken.length > 0) {
      fail('slug_taken', 'Slug già in uso su questo dominio');
    }

    const [link] = await tx
      .insert(smartLinks)
      .values({
        workspaceId: input.workspaceId,
        redirectHostId: input.redirectHostId,
        slug,
        title,
        timezone,
        status: 'draft',
      })
      .returning({ id: smartLinks.id });
    if (link === undefined) fail('invalid_input', 'Creazione Smart Link fallita');

    const { destinationId } = await insertDestination(
      tx,
      link.id,
      destinationLabel,
      input.destination.url,
    );
    await tx
      .update(smartLinks)
      .set({ defaultDestinationId: destinationId })
      .where(eq(smartLinks.id, link.id));

    if (input.qrDesign !== undefined) {
      if (!workspace.entitlements.customQrDesign) {
        fail('feature_unavailable', 'Personalizzazione QR non disponibile');
      }
      const parsedDesign = qrDesignSchema.safeParse(input.qrDesign);
      if (!parsedDesign.success) {
        fail('invalid_design', 'Configurazione QR non valida');
      }
      const design = parsedDesign.data;
      const contrast = validateQrDesign(design);
      if (!contrast.ok) {
        fail(
          'invalid_design',
          contrast.reason === 'inverted'
            ? 'Il QR deve essere scuro su fondo chiaro'
            : 'Contrasto insufficiente per una scansione affidabile',
        );
      }
      const payload = qrPayloadUrl(host.hostname, slug);
      if (!verifyQrRender(renderQrSvg(payload, design), payload)) {
        fail('invalid_design', 'Il QR generato non supera la verifica di lettura');
      }
      await tx.insert(qrDesigns).values({ smartLinkId: link.id, configuration: design });
    }

    if (input.model) {
      const model = input.model;
      const first = await insertDestination(
        tx,
        link.id,
        model.kind === 'ristorante' ? 'Menu pranzo' : 'Biglietti',
        model.kind === 'ristorante' ? model.lunch : model.tickets,
      );
      const second = await insertDestination(
        tx,
        link.id,
        model.kind === 'ristorante' ? 'Menu cena' : 'Programma',
        model.kind === 'ristorante' ? model.dinner : model.program,
      );
      const weekly = (destinationId: string, start: string, end: string): ScheduleRuleInput => ({
        type: 'weekly',
        destinationId,
        intervals: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, start, end })),
      });
      const rules: ScheduleRuleInput[] =
        model.kind === 'ristorante'
          ? [
              weekly(first.destinationId, '11:00', '15:00'),
              weekly(second.destinationId, '18:00', '23:30'),
            ]
          : [
              {
                type: 'date_range',
                destinationId: first.destinationId,
                startsAt: new Date().toISOString(),
                endsAt: model.startsAt,
              },
              {
                type: 'date_range',
                destinationId: second.destinationId,
                startsAt: model.startsAt,
                endsAt: model.endsAt,
              },
            ];
      const scheduled = await replaceSchedule(
        { ...ctx, db: tx },
        { workspaceId: input.workspaceId, smartLinkId: link.id, rules },
      );
      if (!scheduled.ok) throw new ServiceFailure(scheduled.error);
    }
    await audit(tx, ctx, input.workspaceId, link.id, 'smart_link.create', {
      slug,
      customQrDesign: input.qrDesign !== undefined,
    });
    await recompileSmartLink(tx, link.id);
    return { smartLinkId: link.id, destinationId };
  });
}

interface LinkRef {
  workspaceId: string;
  smartLinkId: string;
}

async function transition(
  ctx: ServiceContext,
  ref: LinkRef,
  from: string[],
  to: string,
  action: string,
  extra: Partial<typeof smartLinks.$inferInsert> = {},
): Promise<ServiceResult<{ status: string }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, ref.workspaceId, ref.smartLinkId);
    if (!from.includes(link.status)) {
      fail('invalid_state', `Transizione non consentita da "${link.status}"`);
    }
    if (to === 'published' && link.defaultDestinationId === null) {
      fail('invalid_state', 'Serve una destinazione predefinita prima della pubblicazione');
    }
    if (to === 'published') {
      await assertRequiredDestinationsSafe(tx, link);
      if (ctx.actorUserId === null) {
        fail('invalid_state', 'La pubblicazione richiede un utente verificato');
      }
      const [actor] = await tx
        .select({ emailVerifiedAt: users.emailVerifiedAt, status: users.status })
        .from(users)
        .where(eq(users.id, ctx.actorUserId))
        .limit(1);
      if (actor?.status !== 'active' || actor.emailVerifiedAt === null) {
        fail('invalid_state', 'Verifica prima il tuo indirizzo email');
      }
      const [host] = await tx
        .select({ status: redirectHosts.status })
        .from(redirectHosts)
        .where(eq(redirectHosts.id, link.redirectHostId))
        .limit(1);
      if (host?.status !== 'active') {
        fail('invalid_state', 'Dominio di redirect non attivo');
      }
    }
    await tx
      .update(smartLinks)
      .set({ status: to, updatedAt: new Date(), ...extra })
      .where(eq(smartLinks.id, link.id));
    await audit(tx, ctx, ref.workspaceId, link.id, action, { from: link.status, to });
    await recompileSmartLink(tx, link.id);
    return { status: to };
  });
}

export function publishSmartLink(ctx: ServiceContext, ref: LinkRef) {
  return transition(ctx, ref, ['draft'], 'published', 'smart_link.publish', {
    publishedAt: new Date(),
  });
}

export function pauseSmartLink(ctx: ServiceContext, ref: LinkRef) {
  return transition(ctx, ref, ['published'], 'paused', 'smart_link.pause');
}

export function resumeSmartLink(ctx: ServiceContext, ref: LinkRef) {
  return transition(ctx, ref, ['paused'], 'published', 'smart_link.resume');
}

export function archiveSmartLink(ctx: ServiceContext, ref: LinkRef) {
  return transition(ctx, ref, ['draft', 'published', 'paused'], 'archived', 'smart_link.archive');
}

// --- Destinations -----------------------------------------------------------

export async function addDestination(
  ctx: ServiceContext,
  input: LinkRef & { label: string; url: string },
): Promise<ServiceResult<{ destinationId: string }>> {
  return run(ctx, async (tx) => {
    await tx.execute(sql`SELECT id FROM smart_links WHERE id = ${input.smartLinkId} FOR UPDATE`);
    const link = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(link);
    if (!(await hasNewDestinationCapacity(tx)))
      fail('capacity_reached', 'Nuove destinazioni temporaneamente sospese');
    const workspace = await getWorkspaceEntitlements(tx, input.workspaceId);
    const [destinationCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(destinations)
      .where(eq(destinations.smartLinkId, link.id));
    if ((destinationCount?.count ?? 0) >= workspace.entitlements.maxDestinationsPerLink) {
      fail(
        'limit_reached',
        `Il limite di utilizzo è ${workspace.entitlements.maxDestinationsPerLink} destinazioni per link`,
      );
    }
    const { destinationId } = await insertDestination(tx, link.id, input.label, input.url);
    await audit(tx, ctx, input.workspaceId, link.id, 'destination.add', { destinationId });
    await recompileSmartLink(tx, link.id);
    return { destinationId };
  });
}

export async function updateDestinationUrl(
  ctx: ServiceContext,
  input: LinkRef & { destinationId: string; url: string },
): Promise<ServiceResult<{ versionId: string }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(link);
    if (!(await hasNewDestinationCapacity(tx)))
      fail('capacity_reached', 'Modifiche URL temporaneamente sospese');
    const destRows = await tx
      .select()
      .from(destinations)
      .where(and(eq(destinations.id, input.destinationId), eq(destinations.smartLinkId, link.id)))
      .limit(1);
    if (destRows[0] === undefined) {
      fail('not_found', 'Destinazione non trovata');
    }
    const check = checkDestinationUrl(input.url);
    if (!check.ok) {
      fail('invalid_url', `URL di destinazione non valido (${check.reason})`);
    }
    const [version] = await tx
      .insert(destinationVersions)
      .values({
        destinationId: input.destinationId,
        originalUrl: input.url,
        normalizedUrl: check.normalizedUrl,
        hostname: check.hostname,
        safetyStatus: 'pending',
      })
      .returning({ id: destinationVersions.id });
    if (version === undefined) fail('invalid_input', 'Creazione versione fallita');
    await tx
      .update(destinations)
      .set({ currentVersionId: version.id, updatedAt: new Date() })
      .where(eq(destinations.id, input.destinationId));
    await enqueueSafetyCheck(tx, input.destinationId, version.id);
    await audit(tx, ctx, input.workspaceId, link.id, 'destination.update_url', {
      destinationId: input.destinationId,
      hostname: check.hostname,
    });
    await recompileSmartLink(tx, link.id);
    return { versionId: version.id };
  });
}

export async function updateSmartLinkSettings(
  ctx: ServiceContext,
  input: LinkRef & { title: string; timezone: string },
): Promise<ServiceResult<{ title: string; timezone: string }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(link);
    const title = requiredText(input.title, 200, 'Il titolo');
    const timezone = validTimezone(input.timezone);
    await tx
      .update(smartLinks)
      .set({ title, timezone, updatedAt: new Date() })
      .where(eq(smartLinks.id, link.id));
    await audit(tx, ctx, input.workspaceId, link.id, 'smart_link.update_settings', {
      previousTitle: link.title,
      title,
      previousTimezone: link.timezone,
      timezone,
    });
    await recompileSmartLink(tx, link.id);
    return { title, timezone };
  });
}

export async function updateDestinationSettings(
  ctx: ServiceContext,
  input: LinkRef & { destinationId: string; label: string; enabled: boolean },
): Promise<ServiceResult<{ label: string; enabled: boolean }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(link);
    const [destination] = await tx
      .select()
      .from(destinations)
      .where(and(eq(destinations.id, input.destinationId), eq(destinations.smartLinkId, link.id)))
      .limit(1);
    if (destination === undefined) fail('not_found', 'Destinazione non trovata');
    if (!input.enabled && link.defaultDestinationId === destination.id) {
      fail('invalid_state', 'Scegli prima una nuova destinazione predefinita');
    }
    if (input.enabled && destination.currentVersionId === null) {
      fail('invalid_state', 'Una destinazione senza URL non può essere attivata');
    }
    if (input.enabled && !destination.enabled && destination.currentVersionId !== null) {
      const [version] = await tx
        .select()
        .from(destinationVersions)
        .where(eq(destinationVersions.id, destination.currentVersionId))
        .limit(1);
      if (
        version?.safetyStatus !== 'safe' ||
        version.safetyExpiresAt === null ||
        version.safetyExpiresAt <= new Date()
      ) {
        await enqueueSafetyCheck(tx, destination.id, destination.currentVersionId);
      }
    }
    const label = requiredText(input.label, 120, "L'etichetta");
    await tx
      .update(destinations)
      .set({ label, enabled: input.enabled, updatedAt: new Date() })
      .where(eq(destinations.id, destination.id));
    if (!input.enabled) {
      await tx
        .update(manualOverrides)
        .set({ status: 'ended', endedAt: new Date() })
        .where(
          and(
            eq(manualOverrides.destinationId, destination.id),
            eq(manualOverrides.status, 'active'),
          ),
        );
    }
    await audit(tx, ctx, input.workspaceId, link.id, 'destination.update_settings', {
      destinationId: destination.id,
      previousLabel: destination.label,
      label,
      previousEnabled: destination.enabled,
      enabled: input.enabled,
    });
    await recompileSmartLink(tx, link.id);
    return { label, enabled: input.enabled };
  });
}

export async function setDefaultDestination(
  ctx: ServiceContext,
  input: LinkRef & { destinationId: string },
): Promise<ServiceResult<{ destinationId: string }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(link);
    const [destination] = await tx
      .select()
      .from(destinations)
      .where(and(eq(destinations.id, input.destinationId), eq(destinations.smartLinkId, link.id)))
      .limit(1);
    if (destination === undefined) fail('not_found', 'Destinazione non trovata');
    if (!destination.enabled || destination.currentVersionId === null) {
      fail('invalid_state', 'La destinazione predefinita deve essere attiva e avere un URL');
    }
    await tx
      .update(smartLinks)
      .set({ defaultDestinationId: destination.id, updatedAt: new Date() })
      .where(eq(smartLinks.id, link.id));
    await audit(tx, ctx, input.workspaceId, link.id, 'destination.set_default', {
      previousDestinationId: link.defaultDestinationId,
      destinationId: destination.id,
    });
    await recompileSmartLink(tx, link.id);
    return { destinationId: destination.id };
  });
}

// --- Schedule ----------------------------------------------------------------

export type ScheduleRuleInput =
  | {
      type: 'weekly';
      destinationId: string;
      priority?: number;
      intervals: Array<{ day: number; start: string; end: string }>;
    }
  | {
      type: 'date_range';
      destinationId: string;
      priority?: number;
      startsAt: string;
      endsAt: string;
    };

export async function replaceSchedule(
  ctx: ServiceContext,
  input: LinkRef & { rules: ScheduleRuleInput[] },
): Promise<ServiceResult<{ ruleCount: number }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(link);
    const workspace = await getWorkspaceEntitlements(tx, input.workspaceId);
    if (input.rules.length > 0 && !workspace.entitlements.schedules) {
      fail('feature_unavailable', 'Programmazione non disponibile');
    }

    const linkDestinations = await tx
      .select({ id: destinations.id })
      .from(destinations)
      .where(eq(destinations.smartLinkId, link.id));
    const known = new Set(linkDestinations.map((row) => row.id));
    for (const rule of input.rules) {
      if (!known.has(rule.destinationId)) {
        fail('not_found', 'Una regola punta a una destinazione inesistente');
      }
    }

    await tx.delete(routingRules).where(eq(routingRules.smartLinkId, link.id));
    if (input.rules.length > 0) {
      await tx.insert(routingRules).values(
        input.rules.map((rule) => ({
          smartLinkId: link.id,
          destinationId: rule.destinationId,
          type: rule.type,
          priority: rule.priority ?? 10,
          configuration:
            rule.type === 'weekly'
              ? { schemaVersion: 1, intervals: rule.intervals }
              : { schemaVersion: 1, startsAt: rule.startsAt, endsAt: rule.endsAt },
        })),
      );
    }

    let config: CompiledSmartLinkConfig;
    try {
      config = await recompileSmartLink(tx, link.id);
    } catch {
      fail('invalid_schedule', 'Configurazione della regola non valida');
    }
    const validation = validateRules(config);
    if (!validation.valid) {
      fail('invalid_schedule', 'Le regole si sovrappongono alla stessa priorità');
    }
    await audit(tx, ctx, input.workspaceId, link.id, 'schedule.replace', {
      ruleCount: input.rules.length,
    });
    return { ruleCount: input.rules.length };
  });
}

// --- Manual override ----------------------------------------------------------

export async function setManualOverride(
  ctx: ServiceContext,
  input: LinkRef & { destinationId: string; mode: OverrideMode; endsAt?: string },
): Promise<ServiceResult<{ overrideId: string }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(link);
    const workspace = await getWorkspaceEntitlements(tx, input.workspaceId);
    if (!workspace.entitlements.manualOverrides) {
      fail('feature_unavailable', 'Override manuali non disponibili');
    }
    const destRows = await tx
      .select({ id: destinations.id })
      .from(destinations)
      .where(and(eq(destinations.id, input.destinationId), eq(destinations.smartLinkId, link.id)))
      .limit(1);
    if (destRows[0] === undefined) {
      fail('not_found', 'Destinazione non trovata');
    }
    if (input.mode === 'until_instant') {
      const ends = input.endsAt === undefined ? Number.NaN : Date.parse(input.endsAt);
      if (Number.isNaN(ends) || ends <= Date.now()) {
        fail('invalid_input', 'Serve una scadenza futura per questa modalità');
      }
    }

    await tx
      .update(manualOverrides)
      .set({ status: 'ended', endedAt: new Date() })
      .where(and(eq(manualOverrides.smartLinkId, link.id), eq(manualOverrides.status, 'active')));

    const [override] = await tx
      .insert(manualOverrides)
      .values({
        smartLinkId: link.id,
        destinationId: input.destinationId,
        endingMode: input.mode,
        endsAt: input.endsAt !== undefined ? new Date(input.endsAt) : null,
        actorUserId: ctx.actorUserId,
      })
      .returning({ id: manualOverrides.id });
    if (override === undefined) fail('invalid_input', 'Creazione override fallita');

    await audit(tx, ctx, input.workspaceId, link.id, 'override.set', {
      destinationId: input.destinationId,
      mode: input.mode,
    });
    await recompileSmartLink(tx, link.id);
    return { overrideId: override.id };
  });
}

export async function clearManualOverride(
  ctx: ServiceContext,
  ref: LinkRef,
): Promise<ServiceResult<{ cleared: boolean }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, ref.workspaceId, ref.smartLinkId);
    const result = await tx
      .update(manualOverrides)
      .set({ status: 'ended', endedAt: new Date() })
      .where(and(eq(manualOverrides.smartLinkId, link.id), eq(manualOverrides.status, 'active')))
      .returning({ id: manualOverrides.id });
    await audit(tx, ctx, ref.workspaceId, link.id, 'override.clear', {});
    await recompileSmartLink(tx, link.id);
    return { cleared: result.length > 0 };
  });
}

// --- Reads ---------------------------------------------------------------------

export interface SmartLinkListRow {
  id: string;
  slug: string;
  title: string;
  status: string;
  hostname: string;
  timezone: string;
  compiledConfig: CompiledSmartLinkConfig | null;
  createdAt: Date;
}

export async function listSmartLinks(
  ctx: ServiceContext,
  input: { workspaceId: string },
): Promise<SmartLinkListRow[]> {
  const rows = await ctx.db
    .select({
      id: smartLinks.id,
      slug: smartLinks.slug,
      title: smartLinks.title,
      status: smartLinks.status,
      timezone: smartLinks.timezone,
      hostname: redirectHosts.hostname,
      compiledConfig: smartLinks.compiledConfig,
      createdAt: smartLinks.createdAt,
    })
    .from(smartLinks)
    .innerJoin(redirectHosts, eq(smartLinks.redirectHostId, redirectHosts.id))
    .where(eq(smartLinks.workspaceId, input.workspaceId));
  return rows.map((row) => ({
    ...row,
    compiledConfig: row.compiledConfig as CompiledSmartLinkConfig | null,
  }));
}

export interface SmartLinkDetail {
  id: string;
  slug: string;
  title: string;
  status: string;
  timezone: string;
  hostname: string;
  defaultDestinationId: string | null;
  destinations: Array<{
    id: string;
    label: string;
    enabled: boolean;
    currentUrl: string | null;
    safetyStatus: string | null;
  }>;
  rules: Array<{
    id: string;
    destinationId: string;
    type: string;
    priority: number;
    configuration: unknown;
  }>;
  manualOverride: {
    id: string;
    destinationId: string;
    mode: string;
    startedAt: Date;
    endsAt: Date | null;
  } | null;
  compiledConfig: CompiledSmartLinkConfig | null;
}

export async function getSmartLinkDetail(
  ctx: ServiceContext,
  ref: LinkRef,
): Promise<ServiceResult<SmartLinkDetail>> {
  const linkRows = await ctx.db
    .select({
      id: smartLinks.id,
      slug: smartLinks.slug,
      title: smartLinks.title,
      status: smartLinks.status,
      timezone: smartLinks.timezone,
      defaultDestinationId: smartLinks.defaultDestinationId,
      compiledConfig: smartLinks.compiledConfig,
      hostname: redirectHosts.hostname,
    })
    .from(smartLinks)
    .innerJoin(redirectHosts, eq(smartLinks.redirectHostId, redirectHosts.id))
    .where(and(eq(smartLinks.id, ref.smartLinkId), eq(smartLinks.workspaceId, ref.workspaceId)))
    .limit(1);
  const link = linkRows[0];
  if (link === undefined) {
    return { ok: false, error: { code: 'not_found', message: 'Smart Link non trovato' } };
  }

  const destinationRows = await ctx.db
    .select({
      id: destinations.id,
      label: destinations.label,
      enabled: destinations.enabled,
      currentUrl: destinationVersions.normalizedUrl,
      safetyStatus: destinationVersions.safetyStatus,
      safetyExpiresAt: destinationVersions.safetyExpiresAt,
    })
    .from(destinations)
    .leftJoin(destinationVersions, eq(destinations.currentVersionId, destinationVersions.id))
    .where(eq(destinations.smartLinkId, link.id));

  const ruleRows = await ctx.db
    .select({
      id: routingRules.id,
      destinationId: routingRules.destinationId,
      type: routingRules.type,
      priority: routingRules.priority,
      configuration: routingRules.configuration,
    })
    .from(routingRules)
    .where(eq(routingRules.smartLinkId, link.id));

  const overrideRows = await ctx.db
    .select()
    .from(manualOverrides)
    .where(and(eq(manualOverrides.smartLinkId, link.id), eq(manualOverrides.status, 'active')))
    .limit(1);
  const override = overrideRows[0];
  const compiledConfig = link.compiledConfig as CompiledSmartLinkConfig | null;
  const visibleOverride =
    override !== undefined &&
    compiledConfig !== null &&
    isManualOverrideActive(compiledConfig, new Date().toISOString())
      ? override
      : undefined;

  return {
    ok: true,
    value: {
      id: link.id,
      slug: link.slug,
      title: link.title,
      status: link.status,
      timezone: link.timezone,
      hostname: link.hostname,
      defaultDestinationId: link.defaultDestinationId,
      destinations: destinationRows.map(({ safetyExpiresAt, ...destination }) => ({
        ...destination,
        safetyStatus:
          destination.safetyStatus === 'safe' &&
          (safetyExpiresAt === null || safetyExpiresAt.getTime() <= Date.now())
            ? 'stale'
            : destination.safetyStatus,
      })),
      rules: ruleRows,
      manualOverride:
        visibleOverride === undefined
          ? null
          : {
              id: visibleOverride.id,
              destinationId: visibleOverride.destinationId,
              mode: visibleOverride.endingMode,
              startedAt: visibleOverride.startedAt,
              endsAt: visibleOverride.endsAt,
            },
      compiledConfig,
    },
  };
}

// --- QR design -------------------------------------------------------------------

/** The exact string encoded in exports; `src=qr` is analytics-only. */
export function qrPayloadUrl(hostname: string, slug: string): string {
  return `https://${hostname}/${slug}?src=qr`;
}

export async function getQrDesign(
  ctx: ServiceContext,
  ref: { workspaceId: string; smartLinkId: string },
): Promise<ServiceResult<QrDesign>> {
  const rows = await ctx.db
    .select({ configuration: qrDesigns.configuration })
    .from(qrDesigns)
    .innerJoin(smartLinks, eq(qrDesigns.smartLinkId, smartLinks.id))
    .where(
      and(eq(qrDesigns.smartLinkId, ref.smartLinkId), eq(smartLinks.workspaceId, ref.workspaceId)),
    )
    .limit(1);
  const row = rows[0];
  if (row === undefined) {
    const owned = await ctx.db
      .select({ id: smartLinks.id })
      .from(smartLinks)
      .where(and(eq(smartLinks.id, ref.smartLinkId), eq(smartLinks.workspaceId, ref.workspaceId)))
      .limit(1);
    if (owned[0] === undefined) {
      return { ok: false, error: { code: 'not_found', message: 'Smart Link non trovato' } };
    }
    return { ok: true, value: DEFAULT_QR_DESIGN };
  }
  const parsed = qrDesignSchema.safeParse(row.configuration);
  return { ok: true, value: parsed.success ? parsed.data : DEFAULT_QR_DESIGN };
}

export async function saveQrDesign(
  ctx: ServiceContext,
  input: { workspaceId: string; smartLinkId: string; configuration: unknown },
): Promise<ServiceResult<{ design: QrDesign }>> {
  return run(ctx, async (tx) => {
    const link = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(link);
    const workspace = await getWorkspaceEntitlements(tx, input.workspaceId);
    if (!workspace.entitlements.customQrDesign) {
      fail('feature_unavailable', 'Personalizzazione QR non disponibile');
    }

    const parsed = qrDesignSchema.safeParse(input.configuration);
    if (!parsed.success) {
      fail('invalid_design', 'Configurazione QR non valida');
    }
    const design = parsed.data;
    const contrast = validateQrDesign(design);
    if (!contrast.ok) {
      fail(
        'invalid_design',
        contrast.reason === 'inverted'
          ? 'Il QR deve essere scuro su fondo chiaro'
          : 'Contrasto insufficiente per una scansione affidabile',
      );
    }

    const hostRows = await tx
      .select({ hostname: redirectHosts.hostname })
      .from(redirectHosts)
      .where(eq(redirectHosts.id, link.redirectHostId))
      .limit(1);
    const hostname = hostRows[0]?.hostname;
    if (hostname === undefined) {
      fail('not_found', 'Dominio di redirect non trovato');
    }
    const payload = qrPayloadUrl(hostname, link.slug);
    if (!verifyQrRender(renderQrSvg(payload, design), payload)) {
      fail('invalid_design', 'Il QR generato non supera la verifica di lettura');
    }

    await tx
      .insert(qrDesigns)
      .values({ smartLinkId: link.id, configuration: design })
      .onConflictDoUpdate({
        target: qrDesigns.smartLinkId,
        set: { configuration: design, updatedAt: new Date() },
      });
    await audit(tx, ctx, input.workspaceId, link.id, 'qr_design.save', {
      moduleShape: design.moduleShape,
    });
    return { design };
  });
}

// --- Analytics reads ---------------------------------------------------------------

export type StatsPeriodDays = 7 | 30 | 90;

const DEFAULT_STATS_PERIOD_DAYS: StatsPeriodDays = 30;

export interface LinkStats {
  periodDays: StatsPeriodDays;
  totalScans: number;
  previousTotalScans: number | null;
  todayScans: number;
  estimatedUniqueVisitors: number;
  timeline: Array<{ day: string; scans: number }>;
  bySource: Array<{ key: string; scans: number }>;
  byDevice: Array<{ key: string; scans: number }>;
  byDestination: Array<{ key: string; scans: number }>;
}

/**
 * Privacy-minimized usage for one Smart Link over a supported Europe/Rome
 * reporting period. Raw-event retention is 90 days, so every selectable
 * period is covered. Bots are excluded everywhere; uniques are estimates
 * from the daily-rotating visitor hash.
 */
export async function getLinkStats(
  ctx: ServiceContext,
  ref: { workspaceId: string; smartLinkId: string; days?: StatsPeriodDays },
): Promise<ServiceResult<LinkStats>> {
  const owned = await ctx.db
    .select({ id: smartLinks.id, planCode: workspaces.planCode })
    .from(smartLinks)
    .innerJoin(workspaces, eq(smartLinks.workspaceId, workspaces.id))
    .where(and(eq(smartLinks.id, ref.smartLinkId), eq(smartLinks.workspaceId, ref.workspaceId)))
    .limit(1);
  if (owned[0] === undefined) {
    return { ok: false, error: { code: 'not_found', message: 'Smart Link non trovato' } };
  }

  const periodDays = ref.days ?? DEFAULT_STATS_PERIOD_DAYS;
  const analyticsEntitlements = entitlementsFor(owned[0].planCode);
  if (periodDays > analyticsEntitlements.analyticsMaxDays) {
    return {
      ok: false,
      error: {
        code: 'feature_unavailable',
        message: `Sono disponibili fino a ${analyticsEntitlements.analyticsMaxDays} giorni di statistiche`,
      },
    };
  }
  const windowClause = sql`
    NOT is_bot
    AND smart_link_id = ${ref.smartLinkId}
    AND occurred_at >= now() - make_interval(days => ${periodDays})
  `;

  const totals = await ctx.db.execute(sql`
    SELECT count(*)::int AS scans,
           count(DISTINCT (visitor_hash, (occurred_at AT TIME ZONE ${ANALYTICS_TIMEZONE})::date))::int AS uniques,
           count(*) FILTER (
             WHERE (occurred_at AT TIME ZONE ${ANALYTICS_TIMEZONE})::date = ${romeDay(new Date())}::date
           )::int AS today
    FROM scan_events
    WHERE ${windowClause}
  `);
  const totalRow = totals.rows[0] as { scans: number; uniques: number; today: number };

  let previousTotalScans: number | null = null;
  if (periodDays < 90) {
    const previousTotals = await ctx.db.execute(sql`
      SELECT count(*)::int AS scans
      FROM scan_events
      WHERE NOT is_bot
        AND smart_link_id = ${ref.smartLinkId}
        AND occurred_at >= now() - make_interval(days => ${periodDays * 2})
        AND occurred_at < now() - make_interval(days => ${periodDays})
    `);
    const previousTotalRow = previousTotals.rows[0] as { scans: number };
    previousTotalScans = previousTotalRow.scans;
  }

  const perDay = await ctx.db.execute(sql`
    SELECT (occurred_at AT TIME ZONE ${ANALYTICS_TIMEZONE})::date::text AS day,
           count(*)::int AS scans
    FROM scan_events
    WHERE ${windowClause}
    GROUP BY 1
  `);
  const scansByDay = new Map(
    (perDay.rows as Array<{ day: string; scans: number }>).map((row) => [row.day, row.scans]),
  );
  const timeline: LinkStats['timeline'] = [];
  for (let offset = periodDays - 1; offset >= 0; offset -= 1) {
    const day = romeDay(new Date(Date.now() - offset * 24 * 60 * 60 * 1000));
    timeline.push({ day, scans: scansByDay.get(day) ?? 0 });
  }

  const breakdown = async (column: string): Promise<Array<{ key: string; scans: number }>> => {
    const result = await ctx.db.execute(sql`
      SELECT ${sql.raw(column)}::text AS key, count(*)::int AS scans
      FROM scan_events
      WHERE ${windowClause} AND ${sql.raw(column)} IS NOT NULL
      GROUP BY 1
      ORDER BY 2 DESC
      LIMIT 10
    `);
    return result.rows as Array<{ key: string; scans: number }>;
  };

  const byDestinationRaw = analyticsEntitlements.analyticsBreakdowns
    ? await breakdown('destination_id')
    : [];
  const labels = await ctx.db
    .select({ id: destinations.id, label: destinations.label })
    .from(destinations)
    .where(eq(destinations.smartLinkId, ref.smartLinkId));
  const labelById = new Map(labels.map((row) => [row.id, row.label]));

  return {
    ok: true,
    value: {
      periodDays,
      totalScans: totalRow.scans,
      previousTotalScans,
      todayScans: totalRow.today,
      estimatedUniqueVisitors: totalRow.uniques,
      timeline,
      bySource: analyticsEntitlements.analyticsBreakdowns ? await breakdown('source') : [],
      byDevice: analyticsEntitlements.analyticsBreakdowns ? await breakdown('device_family') : [],
      byDestination: byDestinationRaw.map((row) => ({
        key: labelById.get(row.key) ?? 'Destinazione rimossa',
        scans: row.scans,
      })),
    },
  };
}

/** Today / last-30-days scan counts per link, for the dashboard board. */
export async function listScanCounts(
  ctx: ServiceContext,
  input: { workspaceId: string },
): Promise<Record<string, { today: number; last30Days: number }>> {
  const result = await ctx.db.execute(sql`
    SELECT e.smart_link_id AS id,
           count(*) FILTER (
             WHERE (e.occurred_at AT TIME ZONE ${ANALYTICS_TIMEZONE})::date = ${romeDay(new Date())}::date
           )::int AS today,
           count(*)::int AS last30
    FROM scan_events e
    JOIN smart_links l ON l.id = e.smart_link_id
    WHERE NOT e.is_bot
      AND l.workspace_id = ${input.workspaceId}
      AND e.occurred_at >= now() - interval '30 days'
    GROUP BY 1
  `);
  return Object.fromEntries(
    (result.rows as Array<{ id: string; today: number; last30: number }>).map((row) => [
      row.id,
      { today: row.today, last30Days: row.last30 },
    ]),
  );
}

export function duplicateLink(
  ctx: ServiceContext,
  input: LinkRef & { slug: string; redirectHostId: string },
) {
  return run(ctx, async (tx) => {
    const nested = { ...ctx, db: tx };
    await tx.execute(sql`SELECT id FROM workspaces WHERE id = ${input.workspaceId} FOR UPDATE`);
    const source = await getOwnedLink(tx, input.workspaceId, input.smartLinkId);
    assertNotArchived(source);
    const original = await getSmartLinkDetail(nested, input);
    if (!original.ok) throw new ServiceFailure(original.error);
    const design = await getQrDesign(nested, input);
    if (!design.ok) throw new ServiceFailure(design.error);
    const link = original.value;
    const primary = link.destinations.find((d) => d.id === link.defaultDestinationId);
    if (!primary?.currentUrl) fail('invalid_state', 'Destinazione principale mancante');
    const created = await createSmartLink(nested, {
      workspaceId: input.workspaceId,
      slug: input.slug,
      title: ('Copia di ' + link.title).slice(0, 200),
      timezone: link.timezone,
      redirectHostId: input.redirectHostId,
      destination: { label: primary.label, url: primary.currentUrl },
      qrDesign: design.value,
    });
    if (!created.ok) throw new ServiceFailure(created.error);
    const { smartLinkId, destinationId } = created.value;
    const mapping = new Map([[primary.id, destinationId]]);
    for (const item of link.destinations) {
      if (item.id === primary.id) continue;
      if (!item.currentUrl) fail('invalid_state', 'Destinazione mancante');
      const copy = await addDestination(nested, {
        workspaceId: input.workspaceId,
        smartLinkId,
        label: item.label,
        url: item.currentUrl,
      });
      if (!copy.ok) throw new ServiceFailure(copy.error);
      mapping.set(item.id, copy.value.destinationId);
      if (!item.enabled)
        await tx
          .update(destinations)
          .set({ enabled: false })
          .where(eq(destinations.id, copy.value.destinationId));
    }
    const rules = await tx.select().from(routingRules).where(eq(routingRules.smartLinkId, link.id));
    for (const rule of rules) {
      const mapped = mapping.get(rule.destinationId);
      if (!mapped) fail('invalid_schedule', 'Destinazione mancante');
      await tx.insert(routingRules).values({
        smartLinkId,
        destinationId: mapped,
        type: rule.type,
        configuration: rule.configuration,
        enabled: rule.enabled,
        priority: rule.priority,
      });
    }
    const [logo] = await tx
      .select({ id: qrDesigns.logoAssetId })
      .from(qrDesigns)
      .where(eq(qrDesigns.smartLinkId, link.id))
      .for('share');
    if (logo?.id)
      await tx
        .update(qrDesigns)
        .set({ logoAssetId: logo.id })
        .where(eq(qrDesigns.smartLinkId, smartLinkId));
    await recompileSmartLink(tx, smartLinkId);
    return { smartLinkId };
  });
}
