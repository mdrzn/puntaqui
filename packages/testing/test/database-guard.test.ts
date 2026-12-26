import { afterEach, describe, expect, test } from 'vitest';
import { loadOptionalEnvFile, requireTestDatabaseUrl } from '../src/index.js';

const originalTestUrl = process.env.TEST_DATABASE_URL;
const originalProductionUrl = process.env.DATABASE_URL;

afterEach(() => {
  if (originalTestUrl === undefined) delete process.env.TEST_DATABASE_URL;
  else process.env.TEST_DATABASE_URL = originalTestUrl;
  if (originalProductionUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalProductionUrl;
});

test('a missing optional developer environment file is ignored', () => {
  expect(() =>
    loadOptionalEnvFile(new URL('file:///definitely-missing-puntaqui-test-environment')),
  ).not.toThrow();
});

describe('requireTestDatabaseUrl', () => {
  test('accepts an explicitly named local disposable database', () => {
    process.env.TEST_DATABASE_URL = 'postgresql://user:pass@127.0.0.1:5432/puntaqui_test';
    process.env.DATABASE_URL = 'postgresql://user:pass@127.0.0.1:5432/puntaqui';
    expect(requireTestDatabaseUrl()).toBe(process.env.TEST_DATABASE_URL);
  });

  test('rejects a production-like database containing the substring test', () => {
    process.env.TEST_DATABASE_URL = 'postgresql://user:pass@127.0.0.1:5432/contest_production';
    expect(() => requireTestDatabaseUrl()).toThrow(/explicitly named/);
  });

  test('rejects a non-local test server', () => {
    process.env.TEST_DATABASE_URL = 'postgresql://user:pass@db.example/test_puntaqui';
    expect(() => requireTestDatabaseUrl()).toThrow(/non-local/);
  });

  test('rejects the production database even if it has a test-style name', () => {
    const shared = 'postgresql://user:pass@localhost:5432/puntaqui_test';
    process.env.TEST_DATABASE_URL = shared;
    process.env.DATABASE_URL = shared;
    expect(() => requireTestDatabaseUrl()).toThrow(/must not point/);
  });
});
