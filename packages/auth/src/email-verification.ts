import { hashPassword } from './password.js';
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { schema, type Database } from '@puntaqui/db';

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

export interface VerificationEmailMessage {
  to: string;
  verificationUrl: string;
  expiresAt: Date;
}

/** Adapter boundary for the external transactional provider still to be selected. */
export interface VerificationEmailProvider {
  sendVerificationEmail(message: VerificationEmailMessage): Promise<void>;
}

export type EmailVerificationResult = 'verified' | 'already_verified' | 'expired' | 'invalid';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Issue (or resend) a one-time token. A resend consumes all older outstanding
 * tokens in the same transaction so only the newest link remains valid.
 */
async function issueToken(
  purpose: 'password_reset' | 'email_verification',
  db: Database,
  userId: string,
  options: { ttlMs?: number; now?: Date } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const now = options.now ?? new Date();
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  if (!Number.isInteger(ttlMs) || ttlMs < 60_000) throw new Error('Invalid verification TTL');
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + ttlMs);

  await db.transaction(async (tx) => {
    // Serialize concurrent resends for one account. Without this row lock, two
    // transactions could both invalidate the old token and then each insert a
    // different live replacement.
    const [user] = await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for('update');
    if (user === undefined) throw new Error('Verification user not found');
    await tx
      .update(schema.verificationTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(schema.verificationTokens.userId, userId),
          eq(schema.verificationTokens.purpose, purpose),
          isNull(schema.verificationTokens.usedAt),
        ),
      );
    await tx.insert(schema.verificationTokens).values({
      tokenHash: hashToken(token),
      userId,
      purpose,
      expiresAt,
    });
  });

  return { token, expiresAt };
}

/**
 * Atomically confirm a token while preserving enough state to distinguish a
 * successful earlier confirmation from an invalidated or expired link.
 */
export async function confirmEmailVerificationToken(
  db: Database,
  token: string,
  now = new Date(),
): Promise<EmailVerificationResult> {
  if (token.length < 32 || token.length > 200) return 'invalid';
  return db.transaction(async (tx) => {
    const tokenHash = hashToken(token);
    const [stored] = await tx
      .select({
        userId: schema.verificationTokens.userId,
        expiresAt: schema.verificationTokens.expiresAt,
        usedAt: schema.verificationTokens.usedAt,
      })
      .from(schema.verificationTokens)
      .where(
        and(
          eq(schema.verificationTokens.tokenHash, tokenHash),
          eq(schema.verificationTokens.purpose, 'email_verification'),
        ),
      )
      .limit(1);
    if (stored === undefined) return 'invalid';
    if (stored.usedAt !== null) {
      const [user] = await tx
        .select({ emailVerifiedAt: schema.users.emailVerifiedAt })
        .from(schema.users)
        .where(eq(schema.users.id, stored.userId))
        .limit(1);
      return user?.emailVerifiedAt !== null && user?.emailVerifiedAt !== undefined
        ? 'already_verified'
        : 'invalid';
    }
    if (stored.expiresAt <= now) return 'expired';

    const [consumed] = await tx
      .update(schema.verificationTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(schema.verificationTokens.tokenHash, tokenHash),
          eq(schema.verificationTokens.purpose, 'email_verification'),
          isNull(schema.verificationTokens.usedAt),
          gt(schema.verificationTokens.expiresAt, now),
        ),
      )
      .returning({ userId: schema.verificationTokens.userId });
    if (consumed === undefined) {
      const [user] = await tx
        .select({ emailVerifiedAt: schema.users.emailVerifiedAt })
        .from(schema.users)
        .where(eq(schema.users.id, stored.userId))
        .limit(1);
      return user?.emailVerifiedAt !== null && user?.emailVerifiedAt !== undefined
        ? 'already_verified'
        : 'invalid';
    }
    await tx
      .update(schema.users)
      .set({ emailVerifiedAt: now, updatedAt: now })
      .where(eq(schema.users.id, consumed.userId));
    return 'verified';
  });
}

/** Atomically consume a valid token and mark the account verified exactly once. */
export async function consumeEmailVerificationToken(
  db: Database,
  token: string,
  now = new Date(),
): Promise<boolean> {
  return (await confirmEmailVerificationToken(db, token, now)) === 'verified';
}

export async function sendEmailVerification(
  db: Database,
  provider: VerificationEmailProvider,
  input: {
    userId: string;
    email: string;
    appBaseUrl: string;
    resumeDraft?: boolean;
    model?: string;
  },
): Promise<Date> {
  const issued = await issueEmailVerificationToken(db, input.userId);
  const url = new URL('/verifica-email', input.appBaseUrl);
  url.searchParams.set('token', issued.token);
  if (input.resumeDraft) url.searchParams.set('draft', '1');
  if (input.model === 'evento' || input.model === 'ristorante')
    url.searchParams.set('modello', input.model);
  await provider.sendVerificationEmail({
    to: input.email,
    verificationUrl: url.toString(),
    expiresAt: issued.expiresAt,
  });
  return issued.expiresAt;
}

export function issueEmailVerificationToken(
  db: Database,
  userId: string,
  options: { ttlMs?: number; now?: Date } = {},
) {
  return issueToken('email_verification', db, userId, options);
}
export function issuePasswordReset(db: Database, userId: string) {
  return issueToken('password_reset', db, userId, { ttlMs: 30 * 60 * 1000 });
}
export async function applyPasswordReset(db: Database, token: string, password: string) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token) || password.length < 12 || password.length > 128)
    return false;
  const table = schema.verificationTokens;
  const valid = and(
    eq(table.tokenHash, hashToken(token)),
    eq(table.purpose, 'password_reset'),
    isNull(table.usedAt),
  );
  const [entry] = await db
    .select({ userId: table.userId })
    .from(table)
    .where(and(valid, gt(table.expiresAt, new Date())));
  if (!entry) return false;
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, entry.userId))
      .for('update');
    if (!user?.passwordHash || user.status !== 'active') return false;
    const now = new Date();
    const [consumed] = await tx
      .update(table)
      .set({ usedAt: now })
      .where(and(valid, gt(table.expiresAt, now)))
      .returning({ id: table.id });
    if (!consumed) return false;
    await tx
      .update(schema.users)
      .set({ passwordHash, updatedAt: now })
      .where(eq(schema.users.id, user.id));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
    await tx.insert(schema.auditEvents).values({
      actorType: 'user',
      actorUserId: user.id,
      entityType: 'user',
      entityId: user.id,
      action: 'account.password_reset',
    });
    return true;
  });
}
