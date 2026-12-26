import { describe, expect, test } from 'vitest';
import type {
  CompiledDestination,
  CompiledSmartLinkConfig,
  RoutingRule,
} from '@puntaqui/contracts';
import { isManualOverrideActive, resolveSmartLink, validateRules } from '../src/index';

// --- fixtures -------------------------------------------------------------

function dest(id: string, overrides: Partial<CompiledDestination> = {}): CompiledDestination {
  return {
    id,
    label: id,
    enabled: true,
    versionId: `${id}-v1`,
    url: `https://ristorante.example/${id}`,
    safetyStatus: 'safe',
    safetyExpiresAt: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

const everyDay = [1, 2, 3, 4, 5, 6, 7];

function weekly(
  id: string,
  destinationId: string,
  start: string,
  end: string,
  days: number[] = everyDay,
  priority = 10,
): RoutingRule {
  return {
    id,
    type: 'weekly',
    destinationId,
    priority,
    intervals: days.map((day) => ({ day, start, end })),
  };
}

/**
 * Restaurant demo from the handoff: colazione 07-11, pranzo 11-15,
 * aperitivo 15-18, cena 18:00-23:30, otherwise the booking page (default).
 */
function restaurantConfig(
  overrides: Partial<CompiledSmartLinkConfig> = {},
): CompiledSmartLinkConfig {
  const destinations = Object.fromEntries(
    ['colazione', 'pranzo', 'aperitivo', 'cena', 'prenota'].map((id) => [id, dest(id)]),
  );
  return {
    schemaVersion: 1,
    smartLinkId: 'sl-1',
    configRevision: 1,
    status: 'published',
    safetyBlocked: false,
    billingBlocked: false,
    timezone: 'Europe/Rome',
    defaultDestinationId: 'prenota',
    destinations,
    manualOverride: null,
    rules: [
      weekly('r-colazione', 'colazione', '07:00', '11:00'),
      weekly('r-pranzo', 'pranzo', '11:00', '15:00'),
      weekly('r-aperitivo', 'aperitivo', '15:00', '18:00'),
      weekly('r-cena', 'cena', '18:00', '23:30'),
    ],
    ...overrides,
  };
}

function expectRedirect(config: CompiledSmartLinkConfig, instant: string) {
  const result = resolveSmartLink(config, instant);
  expect(result.outcome).toBe('redirect');
  if (result.outcome !== 'redirect') throw new Error('unreachable');
  return result;
}

// 2026-07-18 is a Saturday. CEST = UTC+2.
const SAT_10_00_LOCAL = '2026-07-18T08:00:00Z';

// --- default destination --------------------------------------------------

describe('default destination', () => {
  test('no rules resolves to the default destination', () => {
    const config = restaurantConfig({ rules: [] });
    const result = expectRedirect(config, SAT_10_00_LOCAL);
    expect(result.destinationId).toBe('prenota');
    expect(result.reason).toBe('default');
    expect(result.ruleId).toBeNull();
  });

  test('outside every rule window resolves to the default destination', () => {
    // 05:00 local, before colazione
    const result = expectRedirect(restaurantConfig(), '2026-07-18T03:00:00Z');
    expect(result.destinationId).toBe('prenota');
    expect(result.reason).toBe('default');
  });
});

// --- weekly boundaries ----------------------------------------------------

describe('weekly interval boundaries (start-inclusive, end-exclusive)', () => {
  test('exactly at interval start selects the starting rule', () => {
    // 11:00:00 CEST = 09:00Z — pranzo starts, colazione ends
    const result = expectRedirect(restaurantConfig(), '2026-07-18T09:00:00Z');
    expect(result.destinationId).toBe('pranzo');
    expect(result.ruleId).toBe('r-pranzo');
    expect(result.reason).toBe('weekly_rule');
  });

  test('exactly at interval end no longer selects the ending rule', () => {
    // 15:00:00 CEST = 13:00Z — pranzo ends, aperitivo starts
    const result = expectRedirect(restaurantConfig(), '2026-07-18T13:00:00Z');
    expect(result.destinationId).toBe('aperitivo');
  });

  test('one second before the end still selects the ending rule', () => {
    const result = expectRedirect(restaurantConfig(), '2026-07-18T12:59:59Z');
    expect(result.destinationId).toBe('pranzo');
  });
});

// --- cross-midnight -------------------------------------------------------

describe('cross-midnight intervals', () => {
  const config = restaurantConfig({
    rules: [weekly('r-notte', 'cena', '18:00', '02:00', [6])], // Saturday 18:00 → Sunday 02:00
  });

  test('active late in the starting day', () => {
    // Saturday 23:30 CEST
    expect(expectRedirect(config, '2026-07-18T21:30:00Z').destinationId).toBe('cena');
  });

  test('still active after midnight in the following day', () => {
    // Sunday 01:30 CEST
    expect(expectRedirect(config, '2026-07-18T23:30:00Z').destinationId).toBe('cena');
  });

  test('inactive exactly at the exclusive end after midnight', () => {
    // Sunday 02:00 CEST
    expect(expectRedirect(config, '2026-07-19T00:00:00Z').destinationId).toBe('prenota');
  });

  test('Sunday-to-Monday interval is active on Monday morning', () => {
    const sundayNight = restaurantConfig({
      rules: [weekly('r-dom', 'cena', '22:00', '03:00', [7])],
    });
    // Monday 01:00 CEST = Sunday 23:00Z
    expect(expectRedirect(sundayNight, '2026-07-19T23:00:00Z').destinationId).toBe('cena');
    // Monday 03:00 CEST — exclusive end
    expect(expectRedirect(sundayNight, '2026-07-20T01:00:00Z').destinationId).toBe('prenota');
  });
});

// --- date ranges ----------------------------------------------------------

describe('date-range rules', () => {
  test('an active date range wins over a matching weekly rule', () => {
    const config = restaurantConfig({
      destinations: {
        ...restaurantConfig().destinations,
        sagra: dest('sagra'),
      },
      rules: [
        ...restaurantConfig().rules,
        {
          id: 'r-sagra',
          type: 'date_range',
          destinationId: 'sagra',
          priority: 10,
          startsAt: '2026-07-18T00:00:00Z',
          endsAt: '2026-07-19T00:00:00Z',
        },
      ],
    });
    // During the pranzo weekly window
    const result = expectRedirect(config, '2026-07-18T10:00:00Z');
    expect(result.destinationId).toBe('sagra');
    expect(result.reason).toBe('date_range_rule');
    expect(result.ruleId).toBe('r-sagra');
  });

  test('date range boundaries are start-inclusive and end-exclusive', () => {
    const config = restaurantConfig({
      destinations: { ...restaurantConfig().destinations, evento: dest('evento') },
      rules: [
        {
          id: 'r-evento',
          type: 'date_range',
          destinationId: 'evento',
          priority: 10,
          startsAt: '2026-07-18T08:00:00Z',
          endsAt: '2026-07-18T09:00:00Z',
        },
      ],
    });
    expect(expectRedirect(config, '2026-07-18T08:00:00Z').destinationId).toBe('evento');
    expect(expectRedirect(config, '2026-07-18T09:00:00Z').destinationId).toBe('prenota');
  });

  test('among overlapping date ranges the lower priority number wins', () => {
    const config = restaurantConfig({
      destinations: {
        ...restaurantConfig().destinations,
        a: dest('a'),
        b: dest('b'),
      },
      rules: [
        {
          id: 'r-a',
          type: 'date_range',
          destinationId: 'a',
          priority: 20,
          startsAt: '2026-07-01T00:00:00Z',
          endsAt: '2026-08-01T00:00:00Z',
        },
        {
          id: 'r-b',
          type: 'date_range',
          destinationId: 'b',
          priority: 5,
          startsAt: '2026-07-01T00:00:00Z',
          endsAt: '2026-08-01T00:00:00Z',
        },
      ],
    });
    expect(expectRedirect(config, SAT_10_00_LOCAL).destinationId).toBe('b');
  });
});

// --- manual overrides -----------------------------------------------------

describe('manual overrides', () => {
  test('until_disabled override wins over active rules', () => {
    const config = restaurantConfig({
      manualOverride: {
        destinationId: 'cena',
        mode: 'until_disabled',
        startedAt: '2026-07-18T07:00:00Z',
        endsAt: null,
      },
    });
    const result = expectRedirect(config, SAT_10_00_LOCAL);
    expect(result.destinationId).toBe('cena');
    expect(result.reason).toBe('manual_override');
    expect(result.ruleId).toBeNull();
  });

  test('until_instant override expires at its end instant (exclusive)', () => {
    const config = restaurantConfig({
      manualOverride: {
        destinationId: 'cena',
        mode: 'until_instant',
        startedAt: '2026-07-18T12:00:00Z',
        endsAt: '2026-07-18T12:30:00Z',
      },
    });
    expect(expectRedirect(config, '2026-07-18T12:15:00Z').destinationId).toBe('cena');
    // At the end instant the schedule (pranzo until 15:00 local) applies again
    expect(expectRedirect(config, '2026-07-18T12:30:00Z').destinationId).toBe('pranzo');
  });

  test('until_next_rule override ends at the next schedule transition', () => {
    const config = restaurantConfig({
      manualOverride: {
        destinationId: 'colazione',
        mode: 'until_next_rule',
        // Started 14:00 local, during pranzo; next schedule change is 15:00 local (13:00Z)
        startedAt: '2026-07-18T12:00:00Z',
        endsAt: null,
      },
    });
    expect(expectRedirect(config, '2026-07-18T12:30:00Z').destinationId).toBe('colazione');
    expect(expectRedirect(config, '2026-07-18T13:30:00Z').destinationId).toBe('aperitivo');
    expect(isManualOverrideActive(config, '2026-07-18T12:30:00Z')).toBe(true);
    expect(isManualOverrideActive(config, '2026-07-18T13:30:00Z')).toBe(false);
  });

  test('override is not active before its start instant', () => {
    const config = restaurantConfig({
      manualOverride: {
        destinationId: 'cena',
        mode: 'until_disabled',
        startedAt: '2026-07-18T12:00:00Z',
        endsAt: null,
      },
    });
    expect(expectRedirect(config, '2026-07-18T08:00:00Z').destinationId).toBe('colazione');
  });
});

// --- Europe/Rome DST ------------------------------------------------------

describe('Europe/Rome daylight saving time', () => {
  // DST starts Sunday 2026-03-29: local clocks jump 02:00 → 03:00 (CET → CEST)
  test('rules use wall-clock time on the DST start day', () => {
    // 05:30Z = 07:30 CEST — colazione is active
    const result = expectRedirect(restaurantConfig(), '2026-03-29T05:30:00Z');
    expect(result.destinationId).toBe('colazione');
  });

  test('an interval inside the spring-forward gap is skipped', () => {
    const config = restaurantConfig({
      rules: [weekly('r-notte', 'cena', '01:00', '03:00', [7])],
    });
    // 00:30Z = 01:30 CET — inside the interval before the jump
    expect(expectRedirect(config, '2026-03-29T00:30:00Z').destinationId).toBe('cena');
    // 01:30Z = 03:30 CEST — the 02:00-02:59 hour never happened; interval over
    expect(expectRedirect(config, '2026-03-29T01:30:00Z').destinationId).toBe('prenota');
  });

  // DST ends Sunday 2026-10-25: local clocks fall back 03:00 → 02:00 (CEST → CET)
  test('an interval in the ambiguous repeated hour matches both occurrences', () => {
    const config = restaurantConfig({
      rules: [weekly('r-notte', 'cena', '02:00', '03:00', [7])],
    });
    // First 02:30 local (CEST) = 00:30Z
    expect(expectRedirect(config, '2026-10-25T00:30:00Z').destinationId).toBe('cena');
    // Second 02:30 local (CET) = 01:30Z
    expect(expectRedirect(config, '2026-10-25T01:30:00Z').destinationId).toBe('cena');
    // 03:30 local (CET) = 02:30Z — after the interval
    expect(expectRedirect(config, '2026-10-25T02:30:00Z').destinationId).toBe('prenota');
  });
});

// --- safety fallback ------------------------------------------------------

describe('unsafe destination fallback', () => {
  test('an active rule with an unsafe destination falls back to the safe default', () => {
    const base = restaurantConfig();
    const config = restaurantConfig({
      destinations: {
        ...base.destinations,
        colazione: dest('colazione', { safetyStatus: 'unsafe' }),
      },
    });
    // 10:00 local — colazione window
    const result = expectRedirect(config, SAT_10_00_LOCAL);
    expect(result.destinationId).toBe('prenota');
    expect(result.reason).toBe('fallback_default');
    expect(result.skippedRules).toEqual([
      { ruleId: 'r-colazione', destinationId: 'colazione', cause: 'destination_ineligible' },
    ]);
  });

  test('a pending (never checked) destination is ineligible — fail closed', () => {
    const base = restaurantConfig();
    const config = restaurantConfig({
      destinations: {
        ...base.destinations,
        colazione: dest('colazione', { safetyStatus: 'pending' }),
      },
    });
    expect(expectRedirect(config, SAT_10_00_LOCAL).destinationId).toBe('prenota');
  });

  test('an expired safe decision is stale at request time and falls back', () => {
    const base = restaurantConfig();
    const config = restaurantConfig({
      destinations: {
        ...base.destinations,
        colazione: dest('colazione', { safetyExpiresAt: '2026-07-18T07:59:59Z' }),
      },
    });
    expect(expectRedirect(config, SAT_10_00_LOCAL)).toMatchObject({
      destinationId: 'prenota',
      reason: 'fallback_default',
    });
  });

  test('a disabled destination is ineligible', () => {
    const base = restaurantConfig();
    const config = restaurantConfig({
      destinations: {
        ...base.destinations,
        colazione: dest('colazione', { enabled: false }),
      },
    });
    expect(expectRedirect(config, SAT_10_00_LOCAL).destinationId).toBe('prenota');
  });

  test('unavailable when no eligible destination remains', () => {
    const base = restaurantConfig();
    const config = restaurantConfig({
      rules: [],
      destinations: {
        ...base.destinations,
        prenota: dest('prenota', { safetyStatus: 'unsafe' }),
      },
    });
    const result = resolveSmartLink(config, SAT_10_00_LOCAL);
    expect(result.outcome).toBe('unavailable');
    if (result.outcome !== 'unavailable') throw new Error('unreachable');
    expect(result.reason).toBe('no_eligible_destination');
  });
});

// --- status and account gates ----------------------------------------------

describe('status and account gates', () => {
  test.each([
    ['draft', 'not_published'],
    ['paused', 'paused'],
    ['archived', 'archived'],
  ] as const)('%s link is unavailable with reason %s', (status, reason) => {
    const result = resolveSmartLink(restaurantConfig({ status }), SAT_10_00_LOCAL);
    expect(result).toMatchObject({ outcome: 'unavailable', reason });
  });

  test('safety block wins over everything', () => {
    const result = resolveSmartLink(restaurantConfig({ safetyBlocked: true }), SAT_10_00_LOCAL);
    expect(result).toMatchObject({ outcome: 'unavailable', reason: 'safety_blocked' });
  });

  test('billing block applies when not safety blocked', () => {
    const result = resolveSmartLink(restaurantConfig({ billingBlocked: true }), SAT_10_00_LOCAL);
    expect(result).toMatchObject({ outcome: 'unavailable', reason: 'billing_blocked' });
  });
});

// --- upcoming transitions ---------------------------------------------------

describe('upcoming transitions', () => {
  test('returns the next three destination changes with correct instants', () => {
    // Saturday 10:00 local (colazione). Next: 11:00→pranzo, 15:00→aperitivo, 18:00→cena
    const result = expectRedirect(restaurantConfig(), SAT_10_00_LOCAL);
    expect(result.nextTransitions).toHaveLength(3);
    expect(result.nextTransitions[0]).toMatchObject({
      at: '2026-07-18T09:00:00Z',
      destinationId: 'pranzo',
      reason: 'weekly_rule',
    });
    expect(result.nextTransitions[1]).toMatchObject({
      at: '2026-07-18T13:00:00Z',
      destinationId: 'aperitivo',
    });
    expect(result.nextTransitions[2]).toMatchObject({
      at: '2026-07-18T16:00:00Z',
      destinationId: 'cena',
    });
  });

  test('includes the fall-back to default when the last rule of the day ends', () => {
    // Saturday 22:00 local (cena until 23:30, then default)
    const result = expectRedirect(restaurantConfig(), '2026-07-18T20:00:00Z');
    expect(result.nextTransitions[0]).toMatchObject({
      at: '2026-07-18T21:30:00Z',
      destinationId: 'prenota',
      reason: 'default',
    });
  });

  test('transition instants respect DST offsets', () => {
    // Saturday 2026-10-24 22:00 local CEST (20:00Z), cena active until 23:30.
    // Next morning colazione starts 07:00 CET = 06:00Z (offset changed overnight).
    const result = expectRedirect(restaurantConfig(), '2026-10-24T20:00:00Z');
    expect(result.nextTransitions[0]).toMatchObject({
      at: '2026-10-24T21:30:00Z',
      destinationId: 'prenota',
    });
    expect(result.nextTransitions[1]).toMatchObject({
      at: '2026-10-25T06:00:00Z',
      destinationId: 'colazione',
    });
  });

  test('a rule-less link still reports its exact safety-expiry transition', () => {
    const result = expectRedirect(restaurantConfig({ rules: [] }), SAT_10_00_LOCAL);
    expect(result.nextTransitions).toEqual([
      {
        at: '2027-01-01T00:00:00Z',
        destinationId: null,
        reason: 'no_eligible_destination',
      },
    ]);
  });
});

// --- validation -------------------------------------------------------------

describe('validateRules', () => {
  test('accepts the restaurant schedule', () => {
    expect(validateRules(restaurantConfig())).toEqual({ valid: true, errors: [] });
  });

  test('rejects overlapping weekly rules at the same priority', () => {
    const config = restaurantConfig({
      rules: [
        weekly('r-a', 'pranzo', '10:00', '14:00', [6], 10),
        weekly('r-b', 'cena', '13:00', '16:00', [6], 10),
      ],
    });
    const result = validateRules(config);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatchObject({
      code: 'weekly_overlap',
      ruleIds: ['r-a', 'r-b'],
    });
  });

  test('detects overlap across midnight', () => {
    const config = restaurantConfig({
      rules: [
        weekly('r-a', 'cena', '22:00', '02:00', [6], 10), // Sat 22:00 → Sun 02:00
        weekly('r-b', 'pranzo', '01:00', '03:00', [7], 10), // Sun 01:00 → 03:00
      ],
    });
    expect(validateRules(config).valid).toBe(false);
  });

  test('allows overlap at different priorities', () => {
    const config = restaurantConfig({
      rules: [
        weekly('r-a', 'pranzo', '10:00', '14:00', [6], 10),
        weekly('r-b', 'cena', '13:00', '16:00', [6], 20),
      ],
    });
    expect(validateRules(config)).toEqual({ valid: true, errors: [] });
  });

  test('rejects overlapping date ranges at the same priority', () => {
    const config = restaurantConfig({
      rules: [
        {
          id: 'r-a',
          type: 'date_range',
          destinationId: 'pranzo',
          priority: 10,
          startsAt: '2026-07-01T00:00:00Z',
          endsAt: '2026-07-20T00:00:00Z',
        },
        {
          id: 'r-b',
          type: 'date_range',
          destinationId: 'cena',
          priority: 10,
          startsAt: '2026-07-15T00:00:00Z',
          endsAt: '2026-07-30T00:00:00Z',
        },
      ],
    });
    const result = validateRules(config);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatchObject({ code: 'date_range_overlap' });
  });
});
