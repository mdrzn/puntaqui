import { describe, expect, test } from 'vitest';
import {
  classifyUserAgent,
  computeVisitorHash,
  referrerHostname,
  scanEventSchema,
} from '../src/index';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const WINDOWS_EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0';
const MAC_FIREFOX_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:127.0) Gecko/20100101 Firefox/127.0';
const GOOGLEBOT_UA =
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/126.0.0.0 Safari/537.36';

describe('classifyUserAgent', () => {
  test('iPhone Safari', () => {
    expect(classifyUserAgent(IPHONE_UA)).toEqual({
      deviceFamily: 'mobile',
      osFamily: 'ios',
      browserFamily: 'safari',
      isBot: false,
    });
  });

  test('Android Chrome', () => {
    expect(classifyUserAgent(ANDROID_CHROME_UA)).toEqual({
      deviceFamily: 'mobile',
      osFamily: 'android',
      browserFamily: 'chrome',
      isBot: false,
    });
  });

  test('Windows Edge is desktop and edge, not chrome', () => {
    expect(classifyUserAgent(WINDOWS_EDGE_UA)).toEqual({
      deviceFamily: 'desktop',
      osFamily: 'windows',
      browserFamily: 'edge',
      isBot: false,
    });
  });

  test('macOS Firefox', () => {
    expect(classifyUserAgent(MAC_FIREFOX_UA)).toEqual({
      deviceFamily: 'desktop',
      osFamily: 'macos',
      browserFamily: 'firefox',
      isBot: false,
    });
  });

  test('known crawlers are flagged as bots', () => {
    expect(classifyUserAgent(GOOGLEBOT_UA).isBot).toBe(true);
    expect(classifyUserAgent('curl/8.5.0').isBot).toBe(true);
    expect(classifyUserAgent('WhatsApp/2.24.10 A').isBot).toBe(true);
  });

  test('missing UA is unknown, not a crash', () => {
    expect(classifyUserAgent(undefined)).toEqual({
      deviceFamily: 'unknown',
      osFamily: 'unknown',
      browserFamily: 'unknown',
      isBot: false,
    });
  });
});

describe('computeVisitorHash', () => {
  const secret = 'segreto-di-test';

  test('same visitor, same Rome day → same hash', () => {
    const a = computeVisitorHash('203.0.113.7', IPHONE_UA, '2026-08-17T08:00:00Z', secret);
    const b = computeVisitorHash('203.0.113.7', IPHONE_UA, '2026-08-17T19:00:00Z', secret);
    expect(a).toBe(b);
  });

  test('rotates across Rome days (23:30 CEST vs 00:30 CEST next day)', () => {
    const a = computeVisitorHash('203.0.113.7', IPHONE_UA, '2026-08-17T21:30:00Z', secret);
    const b = computeVisitorHash('203.0.113.7', IPHONE_UA, '2026-08-17T22:30:00Z', secret);
    expect(a).not.toBe(b);
  });

  test('does not contain the raw IP and differs by visitor and secret', () => {
    const a = computeVisitorHash('203.0.113.7', IPHONE_UA, '2026-08-17T08:00:00Z', secret);
    expect(a).not.toContain('203.0.113.7');
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(
      computeVisitorHash('203.0.113.8', IPHONE_UA, '2026-08-17T08:00:00Z', secret),
    );
    expect(a).not.toBe(
      computeVisitorHash('203.0.113.7', IPHONE_UA, '2026-08-17T08:00:00Z', 'altro'),
    );
  });
});

describe('referrerHostname', () => {
  test('extracts the lowercased hostname only', () => {
    expect(referrerHostname('https://WWW.Instagram.com/p/abc?x=1')).toBe('www.instagram.com');
  });

  test('invalid or missing referrers become null', () => {
    expect(referrerHostname(undefined)).toBeNull();
    expect(referrerHostname('android-app://com.whatsapp')).toBe('com.whatsapp');
    expect(referrerHostname('non è un url')).toBeNull();
  });
});

describe('scanEventSchema', () => {
  test('accepts a complete event and rejects garbage', () => {
    const event = {
      smartLinkId: '00000000-0000-0000-0000-000000000001',
      configRevision: 3,
      destinationId: '00000000-0000-0000-0000-000000000002',
      destinationVersionId: '00000000-0000-0000-0000-000000000003',
      routingRuleId: null,
      occurredAt: '2026-08-17T08:00:00.000Z',
      countryCode: 'IT',
      deviceFamily: 'mobile',
      osFamily: 'ios',
      browserFamily: 'safari',
      referrerHostname: null,
      visitorHash: 'a'.repeat(32),
      source: 'qr',
      isBot: false,
    };
    expect(scanEventSchema.parse(event)).toEqual(event);
    expect(() => scanEventSchema.parse({ ...event, source: 'altro' })).toThrow();
  });
});
