import { issuePasswordReset, applyPasswordReset } from '../src/email-verification';
import { createSession, validateSessionToken } from '../src/session';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDatabase, runMigrations, schema, type DatabaseHandle } from '@puntaqui/db';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import {
  confirmEmailVerificationToken,
  consumeEmailVerificationToken,
  issueEmailVerificationToken,
  sendEmailVerification,
  type VerificationEmailMessage,
  type VerificationEmailProvider,
} from '../src/email-verification';

let handle: DatabaseHandle;
let userId: string;

beforeAll(async () => {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const url = requireTestDatabaseUrl();
  await runMigrations(url);
  handle = createDatabase(url, { max: 2 });
});

beforeEach(async () => {
  await truncateAllTables(handle.db);
  const [user] = await handle.db
    .insert(schema.users)
    .values({ email: 'verify@example.test', emailNormalized: 'verify@example.test' })
    .returning({ id: schema.users.id });
  userId = user!.id;
});

afterAll(async () => {
  await handle?.close();
});

describe('email verification tokens', () => {
  test('stores only a hash and consumes a live token exactly once', async () => {
    const issued = await issueEmailVerificationToken(handle.db, userId);
    const [stored] = await handle.db.select().from(schema.verificationTokens);
    expect(stored!.tokenHash).not.toBe(issued.token);

    expect(await consumeEmailVerificationToken(handle.db, issued.token)).toBe(true);
    expect(await consumeEmailVerificationToken(handle.db, issued.token)).toBe(false);
    const [user] = await handle.db
      .select({ verifiedAt: schema.users.emailVerifiedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId));
    expect(user!.verifiedAt).not.toBeNull();
  });

  test('reports an already completed verification without treating it as an invalid link', async () => {
    const issued = await issueEmailVerificationToken(handle.db, userId);
    expect(await confirmEmailVerificationToken(handle.db, issued.token)).toBe('verified');
    expect(await confirmEmailVerificationToken(handle.db, issued.token)).toBe('already_verified');
  });

  test('resending invalidates the previous outstanding token', async () => {
    const first = await issueEmailVerificationToken(handle.db, userId);
    const second = await issueEmailVerificationToken(handle.db, userId);
    expect(await consumeEmailVerificationToken(handle.db, first.token)).toBe(false);
    expect(await consumeEmailVerificationToken(handle.db, second.token)).toBe(true);
  });

  test('concurrent resends leave exactly one live token', async () => {
    const [first, second] = await Promise.all([
      issueEmailVerificationToken(handle.db, userId),
      issueEmailVerificationToken(handle.db, userId),
    ]);
    const outcomes = await Promise.all([
      consumeEmailVerificationToken(handle.db, first.token),
      consumeEmailVerificationToken(handle.db, second.token),
    ]);
    expect(outcomes.filter(Boolean)).toHaveLength(1);
  });

  test('expired tokens fail closed', async () => {
    const issued = await issueEmailVerificationToken(handle.db, userId, {
      now: new Date('2026-08-18T00:00:00Z'),
      ttlMs: 60_000,
    });
    expect(
      await consumeEmailVerificationToken(
        handle.db,
        issued.token,
        new Date('2026-08-18T00:01:00Z'),
      ),
    ).toBe(false);
  });

  test('distinguishes an expired token from an invalid token', async () => {
    const issued = await issueEmailVerificationToken(handle.db, userId, {
      now: new Date('2026-08-18T00:00:00Z'),
      ttlMs: 60_000,
    });
    expect(
      await confirmEmailVerificationToken(
        handle.db,
        issued.token,
        new Date('2026-08-18T00:01:00Z'),
      ),
    ).toBe('expired');
    expect(await confirmEmailVerificationToken(handle.db, 'x'.repeat(32))).toBe('invalid');
  });

  test('provider interface receives a one-time URL without persisting the raw token', async () => {
    let delivered: VerificationEmailMessage | undefined;
    const provider: VerificationEmailProvider = {
      sendVerificationEmail: (message) => {
        delivered = message;
        return Promise.resolve();
      },
    };
    await sendEmailVerification(handle.db, provider, {
      userId,
      email: 'verify@example.test',
      appBaseUrl: 'https://puntaqui.it',
    });
    expect(delivered?.to).toBe('verify@example.test');
    const token = new URL(delivered!.verificationUrl).searchParams.get('token');
    expect(token).not.toBeNull();
    expect(await consumeEmailVerificationToken(handle.db, token!)).toBe(true);
  });
});

test('recovery tokens are scoped, single use and revoke previous sessions', async () => {
  const invalid = await issuePasswordReset(handle.db, userId);
  expect(await applyPasswordReset(handle.db, invalid.token, 'non-deve-funzionare')).toBe(false);
  await handle.db
    .update(schema.users)
    .set({ passwordHash: 'test-placeholder' })
    .where(eq(schema.users.id, userId));
  const session = await createSession(handle.db, userId);
  const verify = await issueEmailVerificationToken(handle.db, userId);
  const first = await issuePasswordReset(handle.db, userId);
  const latest = await issuePasswordReset(handle.db, userId);
  const password = 'un-esempio-lungo-1234';
  expect(await applyPasswordReset(handle.db, verify.token, password)).toBe(false);
  expect(await applyPasswordReset(handle.db, first.token, password)).toBe(false);
  expect(await applyPasswordReset(handle.db, latest.token, password)).toBe(true);
  expect(await applyPasswordReset(handle.db, latest.token, password)).toBe(false);
  expect(await validateSessionToken(handle.db, session.token)).toBeNull();
});
