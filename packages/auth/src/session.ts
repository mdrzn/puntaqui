import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { schema, type Database } from '@puntaqui/db';

export const SESSION_COOKIE_NAME = 'pq_session';
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  isPlatformAdmin: boolean;
}

export interface ValidatedSession {
  user: SessionUser;
  sessionId: string;
  expiresAt: Date;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(
  db: Database,
  userId: string,
  options: { ttlMs?: number } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + (options.ttlMs ?? DEFAULT_TTL_MS));
  await db.insert(schema.sessions).values({
    tokenHash: hashToken(token),
    userId,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function validateSessionToken(
  db: Database,
  token: string,
): Promise<ValidatedSession | null> {
  const rows = await db
    .select({
      sessionId: schema.sessions.id,
      expiresAt: schema.sessions.expiresAt,
      userId: schema.users.id,
      email: schema.users.email,
      name: schema.users.name,
      isPlatformAdmin: schema.users.isPlatformAdmin,
      userStatus: schema.users.status,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(eq(schema.sessions.tokenHash, hashToken(token)))
    .limit(1);

  const row = rows[0];
  if (row === undefined) {
    return null;
  }
  if (row.expiresAt.getTime() <= Date.now() || row.userStatus !== 'active') {
    await db.delete(schema.sessions).where(eq(schema.sessions.id, row.sessionId));
    return null;
  }
  return {
    user: {
      id: row.userId,
      email: row.email,
      name: row.name,
      isPlatformAdmin: row.isPlatformAdmin,
    },
    sessionId: row.sessionId,
    expiresAt: row.expiresAt,
  };
}

export async function destroySession(db: Database, token: string): Promise<void> {
  await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, hashToken(token)));
}
