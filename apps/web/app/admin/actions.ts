'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  AdminOperationError,
  setAdminAbuseReportStatus,
  setAdminEntitySuspension,
  triggerAdminDestinationRecheck,
  type AbuseReportStatus,
  type AdminContext,
  type AdminEntityType,
} from '@puntaqui/db';
import { requirePlatformAdmin } from '@/lib/auth';
import { getDb } from '@/lib/db';

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

async function context(): Promise<AdminContext> {
  const session = await requirePlatformAdmin();
  return { db: getDb(), actorUserId: session.user.id };
}

function adminError(error: unknown, backTo: string): never {
  if (error instanceof AdminOperationError) {
    redirect(`${backTo}?errore=${encodeURIComponent(error.code)}`);
  }
  throw error;
}

const ENTITY_TYPES = new Set<AdminEntityType>(['user', 'workspace', 'smart_link', 'host']);
export async function setEntitySuspensionAction(formData: FormData): Promise<void> {
  const entityType = field(formData, 'entityType') as AdminEntityType;
  const entityId = field(formData, 'entityId');
  if (!ENTITY_TYPES.has(entityType) || entityId === '') redirect('/admin?errore=invalid_state');
  try {
    await setAdminEntitySuspension(await context(), {
      entityType,
      entityId,
      suspended: field(formData, 'suspended') === 'true',
    });
  } catch (error) {
    adminError(error, '/admin');
  }
  revalidatePath('/admin');
  redirect('/admin?ok=stato');
}

const ABUSE_STATUSES = new Set<AbuseReportStatus>(['reviewing', 'resolved', 'dismissed']);

export async function setAbuseReportStatusAction(formData: FormData): Promise<void> {
  const reportId = field(formData, 'reportId');
  const status = field(formData, 'status') as AbuseReportStatus;
  if (reportId === '' || !ABUSE_STATUSES.has(status)) redirect('/admin?errore=invalid_state');
  try {
    await setAdminAbuseReportStatus(await context(), { reportId, status });
  } catch (error) {
    adminError(error, '/admin');
  }
  revalidatePath('/admin');
  redirect('/admin?ok=abuso');
}

export async function triggerDestinationRecheckAction(formData: FormData): Promise<void> {
  const destinationId = field(formData, 'destinationId');
  if (destinationId === '') redirect('/admin?errore=invalid_state');
  try {
    await triggerAdminDestinationRecheck(await context(), destinationId);
  } catch (error) {
    adminError(error, `/admin/destinations/${destinationId}`);
  }
  revalidatePath('/admin');
  revalidatePath(`/admin/destinations/${destinationId}`);
  redirect(`/admin/destinations/${destinationId}?ok=recheck`);
}
