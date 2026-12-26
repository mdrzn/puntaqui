import { describe, expect, test } from 'vitest';
import { entitlementsFor, isPlanCode } from '../src/index.js';
describe('single free service', () => {
  test.each(['gratis', 'smart', 'pro', 'agency', 'internal'])(
    'equal access for legacy code %s',
    (code) => {
      expect(entitlementsFor(code)).toEqual(entitlementsFor('gratis'));
      expect(entitlementsFor(code)).toMatchObject({
        maxManagedLinks: 250,
        maxDestinationsPerLink: 20,
        schedules: true,
        manualOverrides: true,
        customQrDesign: true,
        qrLogo: true,
        analyticsMaxDays: 90,
        analyticsBreakdowns: true,
      });
    },
  );
  test('legacy validation does not accept arbitrary stored codes', () => {
    expect(isPlanCode('internal')).toBe(false);
  });
});
