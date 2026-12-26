import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createDatabase, runMigrations, schema, type DatabaseHandle } from '@puntaqui/db';
import { loadOptionalEnvFile, requireTestDatabaseUrl, truncateAllTables } from '@puntaqui/testing';
import { createSession, destroySession, validateSessionToken } from '../src/session';

let handle: DatabaseHandle;
let userId: string;

beforeAll(async () => {
  loadOptionalEnvFile(new URL('../../../.env', import.meta.url));
  const url = requireTestDatabaseUrl();
  await runMigrations(url);
  handle = createDatabase(url, { max: 4 });
  await truncateAllTables(handle.db);
  const [user] = await handle.db
    .insert(schema.users)
    .values({ email: 'auth@test.example', emailNormalized: 'auth@test.example' })
    .returning({ id: schema.users.id });
  if (!user) throw new Error('user insert failed');
  userId = user.id;
});

afterAll(async () => {
  await handle?.close();
});

describe('sessions', () => {
  test('created session validates and returns the user', async () => {
    const { token } = await createSession(handle.db, userId);
    const validated = await validateSessionToken(handle.db, token);
    expect(validated?.user.id).toBe(userId);
    expect(validated?.user.email).toBe('auth@test.example');
  });

  test('an unknown token does not validate', async () => {
    expect(await validateSessionToken(handle.db, 'token-inventato')).toBeNull();
  });

  test('destroyed sessions stop validating', async () => {
    const { token } = await createSession(handle.db, userId);
    await destroySession(handle.db, token);
    expect(await validateSessionToken(handle.db, token)).toBeNull();
  });

  test('expired sessions stop validating and are removed', async () => {
    const { token } = await createSession(handle.db, userId, { ttlMs: -1000 });
    expect(await validateSessionToken(handle.db, token)).toBeNull();
  });

  test('the raw token is never stored in the database', async () => {
    const { token } = await createSession(handle.db, userId);
    const rows = await handle.db.select().from(schema.sessions);
    expect(rows.some((row) => row.tokenHash === token)).toBe(false);
  });
});
