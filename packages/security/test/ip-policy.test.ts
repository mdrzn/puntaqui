import { describe, expect, test } from 'vitest';
import { canonicalIpAddress, checkPublicIp } from '../src/ip-policy';

describe('public IP policy', () => {
  test.each([
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.31.255.255',
    '192.168.1.1',
    '192.0.2.10',
    '198.18.0.1',
    '198.51.100.20',
    '203.0.113.30',
    '224.0.0.1',
    '240.0.0.1',
  ])('rejects non-public IPv4 %s', (address) => {
    expect(checkPublicIp(address).public).toBe(false);
  });

  test.each(['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1'])(
    'accepts public IPv4 %s',
    (address) => {
      expect(checkPublicIp(address).public).toBe(true);
    },
  );

  test.each([
    '::',
    '::1',
    'fe80::1',
    'fc00::1',
    'ff00::1',
    '2001:db8::1',
    '3fff::1',
    '::ffff:10.0.0.1',
    '::ffff:192.0.2.1',
  ])('rejects non-public IPv6 %s', (address) => {
    expect(checkPublicIp(address).public).toBe(false);
  });

  test.each(['2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8'])(
    'accepts public IPv6 %s',
    (address) => {
      expect(checkPublicIp(address).public).toBe(true);
    },
  );

  test('canonical identity handles compressed and IPv4-mapped forms', () => {
    expect(canonicalIpAddress('2606:4700:4700::1111')).toBe(
      canonicalIpAddress('2606:4700:4700:0:0:0:0:1111'),
    );
    expect(canonicalIpAddress('::ffff:8.8.8.8')).toBe(canonicalIpAddress('8.8.8.8'));
  });
});
