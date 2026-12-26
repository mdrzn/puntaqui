import { describe, expect, test } from 'vitest';
import { trustedClientIpFromForwardedFor } from '../src/proxy';

describe('trustedClientIpFromForwardedFor', () => {
  test('uses only the rightmost address appended by the trusted local proxy', () => {
    expect(trustedClientIpFromForwardedFor('198.51.100.9, 203.0.113.7')).toBe('203.0.113.7');
  });

  test('ignores malformed forwarded values', () => {
    expect(trustedClientIpFromForwardedFor('spoofed, not-an-ip')).toBeNull();
    expect(trustedClientIpFromForwardedFor('198.51.100.9, not-an-ip')).toBeNull();
    expect(trustedClientIpFromForwardedFor(null)).toBeNull();
  });

  test('supports IPv6', () => {
    expect(trustedClientIpFromForwardedFor('2001:db8::1')).toBe('2001:db8::1');
  });
});
