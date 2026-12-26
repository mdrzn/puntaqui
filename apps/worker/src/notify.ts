import { and, desc, eq } from 'drizzle-orm';
import { schema, type Database } from '@puntaqui/db';
import { loadEnv } from '@puntaqui/config';

export async function notifyOwner(db: Database, payload: unknown) {
  const checkId = (payload as { checkId?: string })?.checkId;
  if (!checkId) throw Error('Missing check id');
  const { users, workspaces, smartLinks, destinations, safetyChecks } = schema;
  const [record] = await db
    .select({
      email: users.email,
      verified: users.emailVerifiedAt,
      id: smartLinks.id,
      label: destinations.label,
      version: safetyChecks.destinationVersionId,
      metadata: safetyChecks.responseMetadata,
    })
    .from(safetyChecks)
    .innerJoin(destinations, eq(destinations.currentVersionId, safetyChecks.destinationVersionId))
    .innerJoin(smartLinks, eq(smartLinks.id, destinations.smartLinkId))
    .innerJoin(workspaces, eq(workspaces.id, smartLinks.workspaceId))
    .innerJoin(users, eq(users.id, workspaces.ownerUserId))
    .where(
      and(
        eq(safetyChecks.id, checkId),
        eq(users.status, 'active'),
        eq(workspaces.status, 'active'),
        eq(smartLinks.status, 'published'),
        eq(destinations.enabled, true),
      ),
    );
  if (!record?.verified) return;
  const [latest] = await db
    .select()
    .from(safetyChecks)
    .where(eq(safetyChecks.destinationVersionId, record.version))
    .orderBy(desc(safetyChecks.checkedAt))
    .limit(1);
  if (
    !latest ||
    (latest.status === 'safe' &&
      ((latest.responseMetadata as { httpStatus?: number })?.httpStatus ?? 0) < 400)
  )
    return;
  const { emailFrom, emailProviderApiKey, appBaseUrl } = loadEnv();
  if (!emailFrom || !emailProviderApiKey || !appBaseUrl) throw Error('Email configuration missing');
  const link = new URL('/links/' + record.id + '?sezione=destinazioni', appBaseUrl);
  const status = (record.metadata as { httpStatus?: number })?.httpStatus;
  const reason =
    status && status >= 400
      ? 'La pagina ha risposto con errore HTTP ' + status + '.'
      : 'La verifica automatica non è riuscita.';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + emailProviderApiKey,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'destination-' + checkId,
    },
    body: JSON.stringify({
      from: emailFrom,
      to: [record.email],
      subject: 'PuntaQui | Controlla la destinazione del QR',
      text:
        reason +
        ' Controlla la destinazione “' +
        record.label +
        '” e il link predefinito nella dashboard.\n\n' +
        link.href,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('Notification error ' + response.status);
}
