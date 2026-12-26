'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';
import { Temporal } from '@js-temporal/polyfill';
import {
  SESSION_COOKIE_NAME,
  confirmEmailVerificationToken,
  createSession,
  destroySession,
  hashPassword,
  sendEmailVerification,
  verifyPassword,
} from '@puntaqui/auth';
import {
  addDestination,
  archiveSmartLink,
  clearManualOverride,
  createSmartLink,
  duplicateLink,
  type CreateSmartLinkInput,
  pauseSmartLink,
  publishSmartLink,
  replaceSchedule,
  resumeSmartLink,
  saveQrDesign,
  schema,
  setDefaultDestination,
  setManualOverride,
  updateDestinationSettings,
  updateDestinationUrl,
  updateSmartLinkSettings,
  type ScheduleRuleInput,
  type ServiceContext,
  type ServiceResult,
} from '@puntaqui/db';
import { loadEnv } from '@puntaqui/config';
import { getDb } from '@/lib/db';
import { getOwnWorkspace, requireSession } from '@/lib/auth';
import { allowRateLimitedAction, requestIpSubject } from '@/lib/rate-limit';
import { verificationEmailConfiguration } from '@/lib/email';

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
// Valid scrypt envelope with a fixed dummy salt/hash. Verification still does
// the same expensive work for missing, inactive, and passwordless accounts.
const DUMMY_PASSWORD_HASH =
  'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function rawField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

async function startSession(userId: string): Promise<void> {
  const { token, expiresAt } = await createSession(getDb(), userId);
  const env = loadEnv();
  const jar = await cookies();
  jar.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    expires: expiresAt,
    path: '/',
  });
}

// --- Auth --------------------------------------------------------------------

export async function loginAction(formData: FormData): Promise<void> {
  const email = field(formData, 'email').toLowerCase();
  const password = rawField(formData, 'password');
  const resumeDraft = field(formData, 'resumeDraft') === '1';
  const selectedModel = field(formData, 'model');
  const loginBack =
    '/login' +
    (resumeDraft
      ? '?riprendi=1'
      : selectedModel === 'ristorante' || selectedModel === 'evento'
        ? '?modello=' + selectedModel
        : '');
  const db = getDb();
  const ipSubject = await requestIpSubject();
  const rateAllowed = await allowRateLimitedAction(db, [
    {
      namespace: 'login-ip',
      subject: ipSubject,
      limit: 20,
      windowMs: FIFTEEN_MINUTES,
    },
    {
      namespace: 'login-account',
      subject: email,
      limit: 10,
      windowMs: FIFTEEN_MINUTES,
    },
  ]);
  if (!rateAllowed) redirect(`${loginBack}${loginBack.includes('?') ? '&' : '?'}errore=limite`);

  const rows = await db
    .select({
      id: schema.users.id,
      passwordHash: schema.users.passwordHash,
      status: schema.users.status,
    })
    .from(schema.users)
    .where(eq(schema.users.emailNormalized, email))
    .limit(1);
  const user = rows[0];

  const passwordMatches = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  const valid =
    user !== undefined && user.status === 'active' && user.passwordHash !== null && passwordMatches;
  if (!valid || user === undefined) {
    redirect(`${loginBack}${loginBack.includes('?') ? '&' : '?'}errore=credenziali`);
  }

  await startSession(user.id);
  await db
    .update(schema.users)
    .set({ lastLoginAt: new Date() })
    .where(eq(schema.users.id, user.id));
  const model = field(formData, 'model');
  if (model === 'evento' || model === 'ristorante') redirect('/links/new?modello=' + model);
  redirect(resumeDraft ? '/links/new?riprendi=1' : '/dashboard');
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE_NAME)?.value;
  if (token !== undefined) {
    await destroySession(getDb(), token);
  }
  jar.delete(SESSION_COOKIE_NAME);
  redirect('/login');
}

// --- Shared helpers ------------------------------------------------------------

async function serviceContext(
  rateNamespace: string,
  backTo: string,
  limit = 120,
): Promise<{ ctx: ServiceContext; workspaceId: string; planCode: string }> {
  const session = await requireSession();
  const workspace = await getOwnWorkspace(session.user.id);
  const allowed = await allowRateLimitedAction(getDb(), [
    {
      namespace: `${rateNamespace}-user`,
      subject: session.user.id,
      limit,
      windowMs: ONE_HOUR,
    },
    {
      namespace: `${rateNamespace}-workspace`,
      subject: workspace.id,
      limit,
      windowMs: ONE_HOUR,
    },
  ]);
  if (!allowed) redirect(`${backTo}${backTo.includes('?') ? '&' : '?'}errore=limite`);
  return {
    ctx: { db: getDb(), actorUserId: session.user.id },
    workspaceId: workspace.id,
    planCode: workspace.planCode,
  };
}

function finish<T>(result: ServiceResult<T>, backTo: string): never {
  if (!result.ok) {
    redirect(
      `${backTo}${backTo.includes('?') ? '&' : '?'}errore=${encodeURIComponent(result.error.code)}`,
    );
  }
  revalidatePath(backTo);
  redirect(backTo);
}

const LINK_SECTIONS = new Set([
  'panoramica',
  'destinazioni',
  'programmazione',
  'qr',
  'impostazioni',
]);

function linkBack(formData: FormData, smartLinkId: string, fallback: string): string {
  const requested = field(formData, 'returnSection');
  const section = LINK_SECTIONS.has(requested) ? requested : fallback;
  return `/links/${smartLinkId}?sezione=${section}`;
}

// --- Smart Links ----------------------------------------------------------------

export async function createLinkAction(formData: FormData): Promise<void> {
  const { ctx, workspaceId } = await serviceContext('smart-link-create', '/links/new', 30);
  const env = loadEnv();
  const db = getDb();
  const hostname = env.premiumRedirectHost;
  const hostRows = await db
    .select({ id: schema.redirectHosts.id })
    .from(schema.redirectHosts)
    .where(eq(schema.redirectHosts.hostname, hostname))
    .limit(1);
  const host = hostRows[0];
  if (host === undefined) {
    redirect('/links/new?errore=host_mancante');
  }

  const source = field(formData, 'duplicate');
  if (source) {
    if (!/^[a-f0-9-]{36}$/.test(source)) redirect('/dashboard');
    const copy = await duplicateLink(ctx, {
      workspaceId,
      smartLinkId: source,
      slug: field(formData, 'slug'),
      redirectHostId: host.id,
    });
    if (!copy.ok) redirect('/links/' + source + '?errore=' + copy.error.code);
    revalidatePath('/dashboard');
    redirect('/links/' + copy.value.smartLinkId);
  }
  let model: CreateSmartLinkInput['model'];
  const kind = field(formData, 'model');
  if (kind === 'ristorante')
    model = { kind, lunch: field(formData, 'firstUrl'), dinner: field(formData, 'secondUrl') };
  if (kind === 'evento') {
    try {
      const instant = (key: string) =>
        Temporal.PlainDateTime.from(field(formData, key))
          .toZonedDateTime('Europe/Rome', { disambiguation: 'reject' })
          .toInstant();
      const start = instant('startsAt'),
        end = instant('endsAt');
      if (start.epochMilliseconds <= Date.now() || Temporal.Instant.compare(start, end) >= 0)
        throw Error();
      model = {
        kind,
        tickets: field(formData, 'firstUrl'),
        program: field(formData, 'secondUrl'),
        startsAt: start.toString(),
        endsAt: end.toString(),
      };
    } catch {
      redirect('/links/new?modello=evento&errore=invalid_schedule');
    }
  }
  const result = await createSmartLink(ctx, {
    ...(model ? { model } : {}),
    workspaceId,
    redirectHostId: host.id,
    slug: field(formData, 'slug'),
    title: field(formData, 'title'),
    destination: {
      label: field(formData, 'destinationLabel') || 'Destinazione principale',
      url: field(formData, 'destinationUrl'),
    },
    ...{
      qrDesign: {
        schemaVersion: 1,
        foreground: field(formData, 'foreground') || '#071c1a',
        background: field(formData, 'background') || '#ffffff',
        moduleShape: field(formData, 'moduleShape') || 'square',
        finderShape: field(formData, 'finderShape') || 'square',
        backgroundShape: field(formData, 'backgroundShape') || 'square',
        padding: Number(field(formData, 'padding') || 4),
        borderRadius: Number(field(formData, 'borderRadius') || 0),
        frameText: field(formData, 'frameText') || null,
      },
    },
  });
  if (!result.ok) {
    const resume = model
      ? '&modello=' + model.kind
      : field(formData, 'resumeDraft') === '1'
        ? '&riprendi=1'
        : '';
    redirect(`/links/new?errore=${encodeURIComponent(result.error.code)}${resume}`);
  }
  revalidatePath('/dashboard');
  redirect(`/links/${result.value.smartLinkId}`);
}

export async function linkStateAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'impostazioni');
  const { ctx, workspaceId } = await serviceContext('smart-link-state', back);
  const intent = field(formData, 'intent');
  const ref = { workspaceId, smartLinkId };

  switch (intent) {
    case 'publish':
      finish(await publishSmartLink(ctx, ref), back);
      break;
    case 'pause':
      finish(await pauseSmartLink(ctx, ref), back);
      break;
    case 'resume':
      finish(await resumeSmartLink(ctx, ref), back);
      break;
    case 'archive':
      finish(await archiveSmartLink(ctx, ref), '/dashboard');
      break;
    default:
      redirect(back);
  }
}

export async function updateDestinationUrlAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'destinazioni');
  const { ctx, workspaceId } = await serviceContext('destination-url-change', back, 60);
  const result = await updateDestinationUrl(ctx, {
    workspaceId,
    smartLinkId,
    destinationId: field(formData, 'destinationId'),
    url: field(formData, 'url'),
  });
  finish(result, back);
}

export async function addDestinationAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'destinazioni');
  const { ctx, workspaceId } = await serviceContext('destination-create', back, 60);
  const result = await addDestination(ctx, {
    workspaceId,
    smartLinkId,
    label: field(formData, 'label'),
    url: field(formData, 'url'),
  });
  finish(result, back);
}

export async function updateLinkSettingsAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'impostazioni');
  const { ctx, workspaceId } = await serviceContext('smart-link-settings', back);
  finish(
    await updateSmartLinkSettings(ctx, {
      workspaceId,
      smartLinkId,
      title: field(formData, 'title'),
      timezone: field(formData, 'timezone'),
    }),
    back,
  );
}

export async function updateDestinationSettingsAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'destinazioni');
  const { ctx, workspaceId } = await serviceContext('destination-settings', back);
  finish(
    await updateDestinationSettings(ctx, {
      workspaceId,
      smartLinkId,
      destinationId: field(formData, 'destinationId'),
      label: field(formData, 'label'),
      enabled: field(formData, 'enabled') === 'true',
    }),
    back,
  );
}

export async function setDefaultDestinationAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'destinazioni');
  const { ctx, workspaceId } = await serviceContext('destination-default', back);
  finish(
    await setDefaultDestination(ctx, {
      workspaceId,
      smartLinkId,
      destinationId: field(formData, 'destinationId'),
    }),
    back,
  );
}

// --- Override ----------------------------------------------------------------------

export async function setOverrideAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'panoramica');
  const { ctx, workspaceId } = await serviceContext('override-set', back);
  const duration = field(formData, 'duration');

  let mode: 'until_disabled' | 'until_instant' | 'until_next_rule' = 'until_disabled';
  let endsAt: string | undefined;
  if (duration === 'next_rule') {
    mode = 'until_next_rule';
  } else if (duration !== 'manual') {
    const hours = Number(duration);
    if (Number.isFinite(hours) && hours > 0) {
      mode = 'until_instant';
      endsAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    }
  }

  const result = await setManualOverride(ctx, {
    workspaceId,
    smartLinkId,
    destinationId: field(formData, 'destinationId'),
    mode,
    ...(endsAt !== undefined ? { endsAt } : {}),
  });
  finish(result, back);
}

export async function clearOverrideAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'panoramica');
  const { ctx, workspaceId } = await serviceContext('override-clear', back);
  finish(await clearManualOverride(ctx, { workspaceId, smartLinkId }), back);
}

// --- Schedule -------------------------------------------------------------------------

interface ScheduleEditorRule {
  type: 'weekly' | 'date_range';
  destinationId: string;
  days?: number[];
  start?: string;
  end?: string;
  startsAtLocal?: string; // datetime-local, interpreted in the link timezone
  endsAtLocal?: string;
}

export async function saveScheduleAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'programmazione');
  const { ctx, workspaceId } = await serviceContext('schedule-save', back);
  const timezone = field(formData, 'timezone') || 'Europe/Rome';

  let parsed: ScheduleEditorRule[];
  try {
    parsed = JSON.parse(field(formData, 'rules')) as ScheduleEditorRule[];
    if (!Array.isArray(parsed)) throw new Error('not an array');
  } catch {
    redirect(`${back}?errore=invalid_schedule`);
  }

  const toInstant = (local: string): string =>
    Temporal.PlainDateTime.from(local)
      .toZonedDateTime(timezone, { disambiguation: 'compatible' })
      .toInstant()
      .toString();

  let rules: ScheduleRuleInput[];
  try {
    rules = parsed.map((rule): ScheduleRuleInput => {
      if (rule.type === 'weekly') {
        const days = (rule.days ?? []).filter((day) => day >= 1 && day <= 7);
        if (days.length === 0 || !rule.start || !rule.end) throw new Error('incomplete');
        return {
          type: 'weekly',
          destinationId: rule.destinationId,
          intervals: days.map((day) => ({ day, start: rule.start!, end: rule.end! })),
        };
      }
      if (!rule.startsAtLocal || !rule.endsAtLocal) throw new Error('incomplete');
      return {
        type: 'date_range',
        destinationId: rule.destinationId,
        priority: 5,
        startsAt: toInstant(rule.startsAtLocal),
        endsAt: toInstant(rule.endsAtLocal),
      };
    });
  } catch {
    redirect(`${back}?errore=invalid_schedule`);
  }

  finish(await replaceSchedule(ctx, { workspaceId, smartLinkId, rules }), back);
}

// --- QR design --------------------------------------------------------------------

export async function saveQrDesignAction(formData: FormData): Promise<void> {
  const smartLinkId = field(formData, 'smartLinkId');
  const back = linkBack(formData, smartLinkId, 'qr');
  const { ctx, workspaceId } = await serviceContext('qr-design-save', back);
  const framePreset = field(formData, 'framePreset');
  const frameText =
    framePreset === ''
      ? null
      : framePreset === 'custom'
        ? field(formData, 'frameCustom') || null
        : framePreset;

  const result = await saveQrDesign(ctx, {
    workspaceId,
    smartLinkId,
    configuration: {
      schemaVersion: 1,
      foreground: field(formData, 'foreground'),
      background: field(formData, 'background'),
      moduleShape: field(formData, 'moduleShape'),
      finderShape: field(formData, 'finderShape'),
      backgroundShape: field(formData, 'backgroundShape') || 'square',
      padding: Number(field(formData, 'padding') || 4),
      borderRadius: Number(field(formData, 'borderRadius') || 0),
      frameText,
    },
  });
  finish(result, back);
}

// --- Public forms (no session) ------------------------------------------------------

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function registerAccountAction(formData: FormData): Promise<void> {
  if (field(formData, 'website') !== '') {
    redirect('/links/new');
  }

  const email = field(formData, 'email').toLowerCase();
  const name = field(formData, 'name').slice(0, 120);
  const businessName = field(formData, 'businessName').slice(0, 200);
  const password = rawField(formData, 'password');
  const passwordConfirmation = rawField(formData, 'passwordConfirmation');
  const resumeDraft = field(formData, 'resumeDraft') === '1';
  const selectedModel = field(formData, 'model');
  const suffix = resumeDraft
    ? '&draft=1'
    : selectedModel === 'ristorante' || selectedModel === 'evento'
      ? '&modello=' + selectedModel
      : '';

  if (!EMAIL_PATTERN.test(email) || email.length > 200) {
    redirect(`/registrazione?errore=email${suffix}`);
  }
  if (password.length < 12 || password.length > 128 || password !== passwordConfirmation) {
    redirect(`/registrazione?errore=password${suffix}`);
  }

  const db = getDb();
  const allowed = await allowRateLimitedAction(db, [
    {
      namespace: 'registration-ip',
      subject: await requestIpSubject(),
      limit: 5,
      windowMs: ONE_HOUR,
    },
    {
      namespace: 'registration-email',
      subject: email,
      limit: 3,
      windowMs: 24 * ONE_HOUR,
    },
  ]);
  if (!allowed) redirect(`/registrazione?errore=limite${suffix}`);

  const passwordHash = await hashPassword(password);
  let userId: string;
  try {
    const account = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(schema.users)
        .values({
          email,
          emailNormalized: email,
          name: name || null,
          passwordHash,
        })
        .returning({ id: schema.users.id });
      if (user === undefined) throw new Error('Account creation failed');

      const workspaceLabel = businessName || name || email.split('@')[0] || 'Il mio spazio';
      const [workspace] = await tx
        .insert(schema.workspaces)
        .values({ name: workspaceLabel, ownerUserId: user.id, planCode: 'gratis' })
        .returning({ id: schema.workspaces.id });
      if (workspace === undefined) throw new Error('Workspace creation failed');

      await tx.insert(schema.workspaceMembers).values({
        workspaceId: workspace.id,
        userId: user.id,
        role: 'owner',
      });
      await tx.insert(schema.auditEvents).values({
        actorType: 'user',
        actorUserId: user.id,
        workspaceId: workspace.id,
        entityType: 'user',
        entityId: user.id,
        action: 'account.registered',
        summary: { planCode: 'gratis', source: resumeDraft ? 'qr_draft' : 'registration' },
      });
      return { userId: user.id };
    });
    userId = account.userId;
  } catch {
    redirect(`/registrazione?errore=account${suffix}`);
  }

  await startSession(userId);
  const emailConfiguration = verificationEmailConfiguration();
  if (emailConfiguration === null) {
    redirect(`/verifica-email?stato=configurazione${suffix}`);
  }
  try {
    await sendEmailVerification(db, emailConfiguration.provider, {
      userId,
      email,
      appBaseUrl: emailConfiguration.appBaseUrl,
      model: selectedModel,
      resumeDraft,
    });
  } catch {
    redirect(`/verifica-email?stato=invio${suffix}`);
  }
  redirect(`/verifica-email?inviata=1${suffix}`);
}

export async function resendVerificationEmailAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const resumeDraft = field(formData, 'resumeDraft') === '1';
  const selectedModel = field(formData, 'model');
  const suffix = resumeDraft
    ? '&draft=1'
    : selectedModel === 'ristorante' || selectedModel === 'evento'
      ? '&modello=' + selectedModel
      : '';
  const db = getDb();
  const [user] = await db
    .select({ email: schema.users.email, emailVerifiedAt: schema.users.emailVerifiedAt })
    .from(schema.users)
    .where(eq(schema.users.id, session.user.id))
    .limit(1);
  if (user === undefined) redirect('/login');
  if (user.emailVerifiedAt !== null) redirect(resumeDraft ? '/links/new?riprendi=1' : '/dashboard');

  const allowed = await allowRateLimitedAction(db, [
    {
      namespace: 'verification-email-user',
      subject: session.user.id,
      limit: 3,
      windowMs: ONE_HOUR,
    },
  ]);
  if (!allowed) redirect(`/verifica-email?stato=limite${suffix}`);
  const configuration = verificationEmailConfiguration();
  if (configuration === null) {
    redirect(`/verifica-email?stato=configurazione${suffix}`);
  }
  try {
    await sendEmailVerification(db, configuration.provider, {
      userId: session.user.id,
      email: user.email,
      appBaseUrl: configuration.appBaseUrl,
      model: selectedModel,
      resumeDraft,
    });
  } catch {
    redirect(`/verifica-email?stato=invio${suffix}`);
  }
  redirect(`/verifica-email?inviata=1${suffix}`);
}

export async function confirmEmailAction(formData: FormData): Promise<void> {
  const token = rawField(formData, 'token');
  const resumeDraft = field(formData, 'resumeDraft') === '1';
  const result = await confirmEmailVerificationToken(getDb(), token);
  if (result === 'already_verified') {
    redirect(`/verifica-email?stato=verificata${resumeDraft ? '&draft=1' : ''}`);
  }
  if (result !== 'verified') {
    redirect(
      `/verifica-email?stato=${result === 'expired' ? 'scaduto' : 'token'}${resumeDraft ? '&draft=1' : ''}`,
    );
  }
  const model = field(formData, 'model');
  if (model === 'evento' || model === 'ristorante') redirect('/links/new?modello=' + model);
  redirect(resumeDraft ? '/links/new?riprendi=1&verificata=1' : '/dashboard?verificata=1');
}

export async function requestAccessAction(formData: FormData): Promise<void> {
  // Honeypot: real browsers leave it empty, naive bots fill it.
  if (field(formData, 'website') !== '') {
    redirect('/registrazione?ok=1');
  }
  const email = field(formData, 'email').toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length > 200) {
    redirect('/registrazione?errore=email');
  }
  const accessRequestAllowed = await allowRateLimitedAction(getDb(), [
    {
      namespace: 'access-request-ip',
      subject: await requestIpSubject(),
      limit: 5,
      windowMs: ONE_HOUR,
    },
    {
      namespace: 'access-request-email',
      subject: email,
      limit: 3,
      windowMs: 24 * ONE_HOUR,
    },
  ]);
  if (!accessRequestAllowed) redirect('/registrazione?errore=limite');
  await getDb()
    .insert(schema.accessRequests)
    .values({
      email,
      businessName: field(formData, 'businessName').slice(0, 200) || null,
      message: field(formData, 'message').slice(0, 1000) || null,
    });
  redirect('/registrazione?ok=1');
}

export async function reportAbuseAction(formData: FormData): Promise<void> {
  if (field(formData, 'website') !== '') {
    redirect('/segnala-abuso?ok=1');
  }
  const reportedUrl = field(formData, 'url').slice(0, 500);
  const reason = field(formData, 'reason');
  const details = field(formData, 'details').slice(0, 2000);
  const reporterEmail = field(formData, 'email').toLowerCase().slice(0, 200);
  if (reportedUrl === '' || reason === '') {
    redirect('/segnala-abuso?errore=campi');
  }
  const abuseAllowed = await allowRateLimitedAction(getDb(), [
    {
      namespace: 'abuse-report-ip',
      subject: await requestIpSubject(),
      limit: 10,
      windowMs: ONE_HOUR,
    },
  ]);
  if (!abuseAllowed) redirect('/segnala-abuso?errore=limite');

  // Attach to the Smart Link when the reported URL matches host/slug.
  let smartLinkId: string | null = null;
  try {
    const parsed = new URL(reportedUrl.startsWith('http') ? reportedUrl : `https://${reportedUrl}`);
    const slug = parsed.pathname.replaceAll('/', '').toLowerCase();
    const rows = await getDb()
      .select({ id: schema.smartLinks.id })
      .from(schema.smartLinks)
      .innerJoin(
        schema.redirectHosts,
        eq(schema.smartLinks.redirectHostId, schema.redirectHosts.id),
      )
      .where(
        and(
          eq(schema.redirectHosts.hostname, parsed.hostname.toLowerCase()),
          eq(schema.smartLinks.slug, slug),
        ),
      )
      .limit(1);
    smartLinkId = rows[0]?.id ?? null;
  } catch {
    // Unparsable input still gets recorded below for manual review.
  }

  await getDb()
    .insert(schema.abuseReports)
    .values({
      smartLinkId,
      reporterEmail: reporterEmail !== '' ? reporterEmail : null,
      reason,
      details: details !== '' ? `${reportedUrl}\n\n${details}` : reportedUrl,
    });
  if (smartLinkId !== null) {
    const versions = await getDb()
      .select({
        destinationId: schema.destinations.id,
        destinationVersionId: schema.destinations.currentVersionId,
      })
      .from(schema.destinations)
      .where(eq(schema.destinations.smartLinkId, smartLinkId));
    const jobs = versions.flatMap((version) =>
      version.destinationVersionId === null
        ? []
        : [
            {
              type: 'destination.safety_check',
              payload: version,
              deduplicationKey: `safety:${version.destinationVersionId}`,
              maxAttempts: 1,
            },
          ],
    );
    if (jobs.length > 0) await getDb().insert(schema.jobs).values(jobs).onConflictDoNothing();
  }
  redirect('/segnala-abuso?ok=1');
}
