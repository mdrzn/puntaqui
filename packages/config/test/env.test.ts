import { describe, expect, test } from 'vitest';
import { loadEnv } from '../src/index';

describe('loadEnv', () => {
  test('applies defaults when source is empty', () => {
    const env = loadEnv({ source: {} });
    expect(env.nodeEnv).toBe('development');
    expect(env.webPort).toBe(4100);
    expect(env.redirectPort).toBe(4200);
    expect(env.freeRedirectHost).toBe('puntaqui.com');
    expect(env.premiumRedirectHost).toBe('pqui.it');
    expect(env.databaseUrl).toBeUndefined();
  });

  test('parses numeric ports from strings', () => {
    const env = loadEnv({ source: { REDIRECT_PORT: '5200' } });
    expect(env.redirectPort).toBe(5200);
  });

  test('exposes an optional Google Web Risk key only to server configuration', () => {
    const env = loadEnv({ source: { GOOGLE_WEB_RISK_API_KEY: 'test-key' } });
    expect(env.googleWebRiskApiKey).toBe('test-key');
  });

  test('parses transactional email configuration', () => {
    const env = loadEnv({
      source: {
        EMAIL_PROVIDER_API_KEY: 're_test',
        EMAIL_FROM: 'PuntaQui <noreply@example.org>',
      },
    });
    expect(env.emailProviderApiKey).toBe('re_test');
    expect(env.emailFrom).toBe('PuntaQui <noreply@example.org>');
  });

  test('rejects a non-numeric port', () => {
    expect(() => loadEnv({ source: { REDIRECT_PORT: 'abc' } })).toThrow(/REDIRECT_PORT/);
  });

  test('treats empty strings as unset', () => {
    const env = loadEnv({ source: { DATABASE_URL: '' } });
    expect(env.databaseUrl).toBeUndefined();
  });

  test('requireDatabase throws when DATABASE_URL is missing', () => {
    expect(() => loadEnv({ source: {}, requireDatabase: true })).toThrow(/DATABASE_URL/);
  });

  test('requireDatabase accepts a postgres URL', () => {
    const env = loadEnv({
      source: { DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/puntaqui' },
      requireDatabase: true,
    });
    expect(env.databaseUrl).toBe('postgresql://u:p@127.0.0.1:5432/puntaqui');
  });
});
