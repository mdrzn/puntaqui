import { describe, expect, test } from 'vitest';
import { checkDestinationUrl } from '../src/index';

describe('checkDestinationUrl', () => {
  test('accepts and normalizes an ordinary https URL', () => {
    const result = checkDestinationUrl('HTTPS://Ristorante.Example:443/Menu?a=1');
    expect(result).toEqual({
      ok: true,
      normalizedUrl: 'https://ristorante.example/Menu?a=1',
      hostname: 'ristorante.example',
    });
  });

  test('accepts plain http', () => {
    const result = checkDestinationUrl('http://esempio.example/pagina');
    expect(result).toMatchObject({ ok: true, hostname: 'esempio.example' });
  });

  test('strips a trailing dot from the hostname', () => {
    const result = checkDestinationUrl('https://esempio.example./x');
    expect(result).toMatchObject({ ok: true, hostname: 'esempio.example' });
  });

  test.each(['ftp://example.com/file', 'javascript:alert(1)', 'data:text/html,x', 'mailto:a@b.c'])(
    'rejects non-http scheme %s',
    (url) => {
      expect(checkDestinationUrl(url)).toEqual({ ok: false, reason: 'scheme' });
    },
  );

  test('rejects embedded credentials', () => {
    expect(checkDestinationUrl('https://user:pass@example.com/')).toEqual({
      ok: false,
      reason: 'credentials',
    });
    expect(checkDestinationUrl('https://user@example.com/')).toEqual({
      ok: false,
      reason: 'credentials',
    });
  });

  test.each([
    'http://localhost/x',
    'http://sub.localhost/x',
    'https://stampante.local/x',
    'https://router.internal/x',
    'http://127.0.0.1/x',
    'http://127.8.9.10/x',
    'http://10.0.0.5/x',
    'http://192.168.1.1/x',
    'http://172.16.0.1/x',
    'http://172.31.255.255/x',
    'http://169.254.169.254/x',
    'http://0.0.0.0/x',
    'http://192.0.2.1/x',
    'http://224.0.0.1/x',
    'http://[::1]/x',
    'http://[fe80::1]/x',
    'http://[fd00::1]/x',
    'http://[::ffff:10.0.0.1]/x',
  ])('rejects local/private target %s', (url) => {
    expect(checkDestinationUrl(url)).toEqual({ ok: false, reason: 'private_target' });
  });

  test('accepts globally reachable IP literals for the pinned network checker', () => {
    expect(checkDestinationUrl('http://8.8.8.8/x')).toMatchObject({
      ok: true,
      hostname: '8.8.8.8',
    });
    expect(checkDestinationUrl('http://[2606:4700:4700::1111]/x')).toMatchObject({ ok: true });
  });

  test('rejects unparsable input and overlong URLs', () => {
    expect(checkDestinationUrl('non è un url')).toEqual({ ok: false, reason: 'invalid' });
    expect(checkDestinationUrl(`https://example.com/${'a'.repeat(3000)}`)).toEqual({
      ok: false,
      reason: 'too_long',
    });
    expect(checkDestinationUrl('https://single-label/path')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(checkDestinationUrl('https://-invalid.example/path')).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  test('accepts 172.x addresses outside the private block', () => {
    expect(checkDestinationUrl('http://172.15.0.1/x')).toMatchObject({ ok: true });
    expect(checkDestinationUrl('http://172.32.0.1/x')).toMatchObject({ ok: true });
  });
});
