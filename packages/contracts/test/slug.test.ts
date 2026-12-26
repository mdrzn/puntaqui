import { describe, expect, test } from 'vitest';
import { validateSlug } from '../src/slug';

describe('validateSlug', () => {
  test.each(['aperitivo', 'menu-2026', 'a', 'sala--eventi', 'x1'])('accepts %s', (slug) => {
    expect(validateSlug(slug)).toEqual({ ok: true });
  });

  test.each([
    ['', 'format'],
    ['Aperitivo', 'format'], // caller must canonicalize to lowercase first
    ['-menu', 'format'],
    ['menu-', 'format'],
    ['café', 'format'],
    ['menu del giorno', 'format'],
    ['a'.repeat(65), 'format'],
  ] as const)('rejects %j with reason %s', (slug, reason) => {
    expect(validateSlug(slug)).toEqual({ ok: false, reason });
  });

  test.each(['admin', 'login', 'api', 'healthz', 'readyz', 'abuse', 'verifica', 'preview'])(
    'rejects reserved system slug %s',
    (slug) => {
      expect(validateSlug(slug)).toEqual({ ok: false, reason: 'reserved' });
    },
  );

  test.each(['paypal', 'poste-italiane', 'accedi-amazon', 'google-verify', 'intesasanpaolo'])(
    'rejects impersonation-prone slug %s',
    (slug) => {
      expect(validateSlug(slug)).toEqual({ ok: false, reason: 'reserved' });
    },
  );

  test('does not overblock ordinary words containing a brand substring', () => {
    // Brand matching is per hyphen-token, so "posteggio" is fine even though
    // it contains "poste".
    expect(validateSlug('posteggio')).toEqual({ ok: true });
    expect(validateSlug('appledistrict')).toEqual({ ok: true });
  });
});
