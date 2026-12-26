import { describe, expect, test } from 'vitest';
import { compileSmartLink, type CompileInput } from '../src/compile';

function baseInput(overrides: Partial<CompileInput> = {}): CompileInput {
  return {
    smartLink: {
      id: 'sl-1',
      configRevision: 7,
      status: 'published',
      timezone: 'Europe/Rome',
      defaultDestinationId: 'd-prenota',
      suspendedAt: null,
    },
    workspaceStatus: 'active',
    destinations: [
      {
        id: 'd-prenota',
        label: 'Prenota',
        enabled: true,
        version: {
          id: 'dv-1',
          normalizedUrl: 'https://ristorante.example/prenota',
          safetyStatus: 'safe',
          safetyExpiresAt: new Date('2027-01-01T00:00:00Z'),
        },
      },
      {
        id: 'd-pranzo',
        label: 'Menu pranzo',
        enabled: true,
        version: {
          id: 'dv-2',
          normalizedUrl: 'https://ristorante.example/pranzo',
          safetyStatus: 'safe',
          safetyExpiresAt: new Date('2027-01-01T00:00:00Z'),
        },
      },
    ],
    rules: [
      {
        id: 'r-1',
        destinationId: 'd-pranzo',
        type: 'weekly',
        priority: 10,
        enabled: true,
        configuration: {
          schemaVersion: 1,
          intervals: [{ day: 6, start: '11:00', end: '15:00' }],
        },
      },
    ],
    manualOverride: null,
    ...overrides,
  };
}

describe('compileSmartLink', () => {
  test('produces a valid compiled configuration', () => {
    const config = compileSmartLink(baseInput());
    expect(config.schemaVersion).toBe(1);
    expect(config.smartLinkId).toBe('sl-1');
    expect(config.configRevision).toBe(7);
    expect(config.status).toBe('published');
    expect(config.safetyBlocked).toBe(false);
    expect(config.billingBlocked).toBe(false);
    expect(config.defaultDestinationId).toBe('d-prenota');
    expect(config.destinations['d-pranzo']).toMatchObject({
      url: 'https://ristorante.example/pranzo',
      versionId: 'dv-2',
      safetyStatus: 'safe',
      safetyExpiresAt: '2027-01-01T00:00:00.000Z',
    });
    expect(config.rules).toEqual([
      {
        id: 'r-1',
        type: 'weekly',
        destinationId: 'd-pranzo',
        priority: 10,
        intervals: [{ day: 6, start: '11:00', end: '15:00' }],
      },
    ]);
  });

  test('a suspension timestamp marks the link safety-blocked', () => {
    const config = compileSmartLink(
      baseInput({
        smartLink: { ...baseInput().smartLink, suspendedAt: new Date('2026-08-01T00:00:00Z') },
      }),
    );
    expect(config.safetyBlocked).toBe(true);
  });

  test('a billing-blocked workspace marks the link billing-blocked', () => {
    const config = compileSmartLink(baseInput({ workspaceStatus: 'billing_blocked' }));
    expect(config.billingBlocked).toBe(true);
  });

  test('a suspended workspace marks the link safety-blocked', () => {
    const config = compileSmartLink(baseInput({ workspaceStatus: 'suspended' }));
    expect(config.safetyBlocked).toBe(true);
  });

  test('destinations without a current version are excluded', () => {
    const input = baseInput();
    input.destinations.push({
      id: 'd-nuova',
      label: 'Senza versione',
      enabled: true,
      version: null,
    });
    const config = compileSmartLink(input);
    expect(config.destinations['d-nuova']).toBeUndefined();
  });

  test('disabled rules are excluded', () => {
    const input = baseInput();
    const rule = input.rules[0];
    if (!rule) throw new Error('fixture rule missing');
    rule.enabled = false;
    const config = compileSmartLink(input);
    expect(config.rules).toEqual([]);
  });

  test('date range rules compile from configuration JSON', () => {
    const config = compileSmartLink(
      baseInput({
        rules: [
          {
            id: 'r-2',
            destinationId: 'd-pranzo',
            type: 'date_range',
            priority: 5,
            enabled: true,
            configuration: {
              schemaVersion: 1,
              startsAt: '2026-08-01T00:00:00Z',
              endsAt: '2026-08-15T00:00:00Z',
            },
          },
        ],
      }),
    );
    expect(config.rules[0]).toMatchObject({
      type: 'date_range',
      startsAt: '2026-08-01T00:00:00Z',
      endsAt: '2026-08-15T00:00:00Z',
    });
  });

  test('manual override rows compile with their ending mode', () => {
    const config = compileSmartLink(
      baseInput({
        manualOverride: {
          destinationId: 'd-pranzo',
          endingMode: 'until_instant',
          startedAt: new Date('2026-08-10T10:00:00Z'),
          endsAt: new Date('2026-08-10T12:00:00Z'),
        },
      }),
    );
    expect(config.manualOverride).toEqual({
      destinationId: 'd-pranzo',
      mode: 'until_instant',
      startedAt: '2026-08-10T10:00:00.000Z',
      endsAt: '2026-08-10T12:00:00.000Z',
    });
  });

  test('rejects malformed rule configuration JSON', () => {
    expect(() =>
      compileSmartLink(
        baseInput({
          rules: [
            {
              id: 'r-bad',
              destinationId: 'd-pranzo',
              type: 'weekly',
              priority: 10,
              enabled: true,
              configuration: { schemaVersion: 1, intervals: [{ day: 9, start: 'x', end: 'y' }] },
            },
          ],
        }),
      ),
    ).toThrow();
  });
});
