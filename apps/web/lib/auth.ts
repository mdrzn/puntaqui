import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { SESSION_COOKIE_NAME, validateSessionToken, type ValidatedSession } from '@puntaqui/auth';
import { schema } from '@puntaqui/db';
import { getDb } from './db';

export const getSession = cache(async (): Promise<ValidatedSession | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE_NAME)?.value;
  if (token === undefined) return null;
  return validateSessionToken(getDb(), token);
});

export async function requireSession(): Promise<ValidatedSession> {
  const session = await getSession();
  if (session === null) redirect('/login');
  return session;
}

export async function requirePlatformAdmin(): Promise<ValidatedSession> {
  const session = await requireSession();
  if (!session.user.isPlatformAdmin) redirect('/dashboard');
  return session;
}

export const getOwnWorkspace = cache(async (userId: string) => {
  const rows = await getDb()
    .select({
      id: schema.workspaces.id,
      name: schema.workspaces.name,
      planCode: schema.workspaces.planCode,
      emailVerifiedAt: schema.users.emailVerifiedAt,
    })
    .from(schema.workspaces)
    .innerJoin(schema.users, eq(schema.users.id, schema.workspaces.ownerUserId))
    .where(eq(schema.workspaces.ownerUserId, userId))
    .limit(1);
  const workspace = rows[0];
  if (workspace === undefined) {
    throw new Error('Nessun workspace per questo utente');
  }
  return workspace;
});
