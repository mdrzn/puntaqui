import { Temporal } from '@js-temporal/polyfill';
import type {
  CompiledSmartLinkConfig,
  CompiledDestination,
  DateRangeRule,
  ManualOverride,
  ResolutionResult,
  SkippedRule,
  UnavailableReason,
  UpcomingTransition,
  WeeklyRule,
} from '@puntaqui/contracts';

const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

/** Weekly rules repeat every 7 days: if resolution changes at all because of
 * them, it changes within this many days. Date ranges are enumerated over the
 * full horizon separately. */
const WEEKLY_SCAN_DAYS = 9;
const DATE_RANGE_SCAN_DAYS = 400;

export interface ResolveOptions {
  maxTransitions?: number;
}

export interface ValidationError {
  code: 'weekly_overlap' | 'date_range_overlap';
  ruleIds: string[];
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

interface CoreRedirect {
  kind: 'redirect';
  destination: CompiledDestination;
  ruleId: string | null;
  reason: 'manual_override' | 'date_range_rule' | 'weekly_rule' | 'default' | 'fallback_default';
  skippedRules: SkippedRule[];
}

interface CoreUnavailable {
  kind: 'unavailable';
  reason: UnavailableReason;
  skippedRules: SkippedRule[];
}

type CoreResult = CoreRedirect | CoreUnavailable;

function parseMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function toEpochMs(instant: string): number {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid instant: ${instant}`);
  }
  return ms;
}

function isEligible(
  destination: CompiledDestination | undefined,
  instantMs: number,
): destination is CompiledDestination {
  return (
    destination !== undefined &&
    destination.enabled &&
    destination.safetyStatus === 'safe' &&
    destination.safetyExpiresAt !== null &&
    toEpochMs(destination.safetyExpiresAt) > instantMs
  );
}

function nextIsoDay(day: number): number {
  return day === 7 ? 1 : day + 1;
}

/** Match a weekly interval against local wall-clock time. Start-inclusive,
 * end-exclusive; `end <= start` crosses midnight into the following day. */
function weeklyIntervalMatches(
  interval: { day: number; start: string; end: string },
  localDay: number,
  localMinutes: number,
): boolean {
  const start = parseMinutes(interval.start);
  const end = parseMinutes(interval.end);
  if (end > start) {
    return localDay === interval.day && localMinutes >= start && localMinutes < end;
  }
  return (
    (localDay === interval.day && localMinutes >= start) ||
    (localDay === nextIsoDay(interval.day) && localMinutes < end)
  );
}

function weeklyRuleMatches(rule: WeeklyRule, zoned: Temporal.ZonedDateTime): boolean {
  const localMinutes = zoned.hour * 60 + zoned.minute;
  return rule.intervals.some((interval) =>
    weeklyIntervalMatches(interval, zoned.dayOfWeek, localMinutes),
  );
}

function dateRangeRuleActive(rule: DateRangeRule, instantMs: number): boolean {
  return instantMs >= toEpochMs(rule.startsAt) && instantMs < toEpochMs(rule.endsAt);
}

/** Resolve rules + default only — no manual override, used both by the main
 * resolver and to determine when an `until_next_rule` override expires. */
function resolveSchedule(config: CompiledSmartLinkConfig, instantMs: number): CoreResult {
  const skippedRules: SkippedRule[] = [];
  const zoned = Temporal.Instant.fromEpochMilliseconds(instantMs).toZonedDateTimeISO(
    config.timezone,
  );

  const activeDateRanges = config.rules
    .filter((rule): rule is DateRangeRule => rule.type === 'date_range')
    .filter((rule) => dateRangeRuleActive(rule, instantMs))
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        toEpochMs(a.startsAt) - toEpochMs(b.startsAt) ||
        a.id.localeCompare(b.id),
    );
  const matchingWeekly = config.rules
    .filter((rule): rule is WeeklyRule => rule.type === 'weekly')
    .filter((rule) => weeklyRuleMatches(rule, zoned))
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));

  for (const rule of [...activeDateRanges, ...matchingWeekly]) {
    const destination = config.destinations[rule.destinationId];
    if (isEligible(destination, instantMs)) {
      return {
        kind: 'redirect',
        destination,
        ruleId: rule.id,
        reason: rule.type === 'date_range' ? 'date_range_rule' : 'weekly_rule',
        skippedRules,
      };
    }
    skippedRules.push({
      ruleId: rule.id,
      destinationId: rule.destinationId,
      cause: 'destination_ineligible',
    });
  }

  const fallback =
    config.defaultDestinationId !== null
      ? config.destinations[config.defaultDestinationId]
      : undefined;
  if (isEligible(fallback, instantMs)) {
    return {
      kind: 'redirect',
      destination: fallback,
      ruleId: null,
      reason: skippedRules.length > 0 ? 'fallback_default' : 'default',
      skippedRules,
    };
  }
  return { kind: 'unavailable', reason: 'no_eligible_destination', skippedRules };
}

/** Instant (epoch ms) of the first schedule-only resolution change strictly
 * after `fromMs`, or null if the schedule never changes within the horizon. */
function scheduleTransitionAfter(config: CompiledSmartLinkConfig, fromMs: number): number | null {
  const boundaries = collectScheduleBoundaries(config, fromMs);
  const reference = resolutionKey(resolveSchedule(config, fromMs));
  for (const boundaryMs of boundaries) {
    if (resolutionKey(resolveSchedule(config, boundaryMs)) !== reference) {
      return boundaryMs;
    }
  }
  return null;
}

function overrideEndMs(config: CompiledSmartLinkConfig, override: ManualOverride): number | null {
  switch (override.mode) {
    case 'until_disabled':
      return null;
    case 'until_instant':
      return override.endsAt !== null ? toEpochMs(override.endsAt) : null;
    case 'until_next_rule':
      return scheduleTransitionAfter(config, toEpochMs(override.startedAt));
  }
}

function overrideActive(
  config: CompiledSmartLinkConfig,
  override: ManualOverride,
  instantMs: number,
): boolean {
  if (instantMs < toEpochMs(override.startedAt)) {
    return false;
  }
  const endMs = overrideEndMs(config, override);
  return endMs === null || instantMs < endMs;
}

/** Whether the stored override is effective at the supplied instant. Useful
 * to keep management UIs consistent with redirect resolution. */
export function isManualOverrideActive(config: CompiledSmartLinkConfig, instant: string): boolean {
  return (
    config.manualOverride !== null &&
    overrideActive(config, config.manualOverride, toEpochMs(instant))
  );
}

function resolveCore(config: CompiledSmartLinkConfig, instantMs: number): CoreResult {
  if (config.safetyBlocked) {
    return { kind: 'unavailable', reason: 'safety_blocked', skippedRules: [] };
  }
  if (config.billingBlocked) {
    return { kind: 'unavailable', reason: 'billing_blocked', skippedRules: [] };
  }
  if (config.status !== 'published') {
    const reason =
      config.status === 'paused'
        ? 'paused'
        : config.status === 'archived'
          ? 'archived'
          : 'not_published';
    return { kind: 'unavailable', reason, skippedRules: [] };
  }

  if (config.manualOverride !== null && overrideActive(config, config.manualOverride, instantMs)) {
    const destination = config.destinations[config.manualOverride.destinationId];
    if (isEligible(destination, instantMs)) {
      return {
        kind: 'redirect',
        destination,
        ruleId: null,
        reason: 'manual_override',
        skippedRules: [],
      };
    }
    // An override pointing at an ineligible destination is ignored; the
    // schedule below decides instead.
  }

  return resolveSchedule(config, instantMs);
}

function resolutionKey(result: CoreResult): string {
  return result.kind === 'redirect'
    ? `redirect:${result.destination.id}`
    : `unavailable:${result.reason}`;
}

/** All instants at which the outcome may change, sorted ascending, strictly
 * after `fromMs`. Wall-clock boundaries are converted per-occurrence so DST
 * offset changes are respected. */
function collectScheduleBoundaries(config: CompiledSmartLinkConfig, fromMs: number): number[] {
  const boundaries = new Set<number>();
  const startZoned = Temporal.Instant.fromEpochMilliseconds(fromMs).toZonedDateTimeISO(
    config.timezone,
  );
  const firstDate = startZoned.toPlainDate();

  const addLocalBoundary = (date: Temporal.PlainDate, minutes: number) => {
    let boundaryDate = date;
    let boundaryMinutes = minutes;
    if (boundaryMinutes >= MINUTES_PER_DAY) {
      boundaryDate = boundaryDate.add({ days: 1 });
      boundaryMinutes -= MINUTES_PER_DAY;
    }
    const zoned = boundaryDate
      .toPlainDateTime({
        hour: Math.floor(boundaryMinutes / 60),
        minute: boundaryMinutes % 60,
      })
      .toZonedDateTime(config.timezone, { disambiguation: 'compatible' });
    boundaries.add(zoned.epochMilliseconds);
  };

  for (let offset = 0; offset <= WEEKLY_SCAN_DAYS; offset += 1) {
    const date = firstDate.add({ days: offset });
    for (const rule of config.rules) {
      if (rule.type !== 'weekly') continue;
      for (const interval of rule.intervals) {
        if (interval.day !== date.dayOfWeek) continue;
        const start = parseMinutes(interval.start);
        const end = parseMinutes(interval.end);
        addLocalBoundary(date, start);
        // Cross-midnight intervals end on the following day.
        addLocalBoundary(date, end <= start ? end + MINUTES_PER_DAY : end);
      }
    }
  }

  const horizonMs = fromMs + DATE_RANGE_SCAN_DAYS * 24 * 60 * 60 * 1000;
  for (const rule of config.rules) {
    if (rule.type !== 'date_range') continue;
    for (const instant of [toEpochMs(rule.startsAt), toEpochMs(rule.endsAt)]) {
      if (instant <= horizonMs) {
        boundaries.add(instant);
      }
    }
  }

  for (const destination of Object.values(config.destinations)) {
    if (destination.safetyExpiresAt !== null) {
      boundaries.add(toEpochMs(destination.safetyExpiresAt));
    }
  }

  return [...boundaries].filter((ms) => ms > fromMs).sort((a, b) => a - b);
}

function computeTransitions(
  config: CompiledSmartLinkConfig,
  instantMs: number,
  maxTransitions: number,
): UpcomingTransition[] {
  const boundaries = new Set(collectScheduleBoundaries(config, instantMs));
  if (config.manualOverride !== null) {
    for (const candidate of [
      toEpochMs(config.manualOverride.startedAt),
      overrideEndMs(config, config.manualOverride),
    ]) {
      if (candidate !== null && candidate > instantMs) {
        boundaries.add(candidate);
      }
    }
  }

  const transitions: UpcomingTransition[] = [];
  let previousKey = resolutionKey(resolveCore(config, instantMs));
  for (const boundaryMs of [...boundaries].sort((a, b) => a - b)) {
    const result = resolveCore(config, boundaryMs);
    const key = resolutionKey(result);
    if (key !== previousKey) {
      transitions.push({
        at: Temporal.Instant.fromEpochMilliseconds(boundaryMs).toString(),
        destinationId: result.kind === 'redirect' ? result.destination.id : null,
        reason: result.reason,
      });
      previousKey = key;
      if (transitions.length >= maxTransitions) break;
    }
  }
  return transitions;
}

/**
 * Pure, deterministic Smart Link resolution. Callers supply the exact instant
 * (ISO-8601); the resolver never reads the system clock.
 */
export function resolveSmartLink(
  config: CompiledSmartLinkConfig,
  instant: string,
  options: ResolveOptions = {},
): ResolutionResult {
  const instantMs = toEpochMs(instant);
  const maxTransitions = options.maxTransitions ?? 3;
  const core = resolveCore(config, instantMs);

  const gateBlocked = core.kind === 'unavailable' && core.reason !== 'no_eligible_destination';
  const nextTransitions = gateBlocked ? [] : computeTransitions(config, instantMs, maxTransitions);

  if (core.kind === 'unavailable') {
    return {
      outcome: 'unavailable',
      reason: core.reason,
      skippedRules: core.skippedRules,
      nextTransitions,
    };
  }
  return {
    outcome: 'redirect',
    url: core.destination.url,
    destinationId: core.destination.id,
    destinationVersionId: core.destination.versionId,
    ruleId: core.ruleId,
    reason: core.reason,
    skippedRules: core.skippedRules,
    nextTransitions,
  };
}

/** Minutes-of-week ranges covered by a weekly interval, split at week wrap. */
function intervalWeekRanges(interval: {
  day: number;
  start: string;
  end: string;
}): Array<[number, number]> {
  const dayOffset = (interval.day - 1) * MINUTES_PER_DAY;
  const start = dayOffset + parseMinutes(interval.start);
  const end =
    parseMinutes(interval.end) > parseMinutes(interval.start)
      ? dayOffset + parseMinutes(interval.end)
      : dayOffset + MINUTES_PER_DAY + parseMinutes(interval.end);
  if (end <= MINUTES_PER_WEEK) {
    return [[start, end]];
  }
  return [
    [start, MINUTES_PER_WEEK],
    [0, end - MINUTES_PER_WEEK],
  ];
}

function rangesOverlap(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[1] && b[0] < a[1];
}

/**
 * Reject overlapping rules at the same priority so resolution stays
 * unambiguous; overlaps across different priorities are allowed and resolved
 * by priority order.
 */
export function validateRules(config: CompiledSmartLinkConfig): ValidationResult {
  const errors: ValidationError[] = [];
  const rules = config.rules;

  for (let i = 0; i < rules.length; i += 1) {
    for (let j = i + 1; j < rules.length; j += 1) {
      const a = rules[i];
      const b = rules[j];
      if (a === undefined || b === undefined) continue;
      if (a.priority !== b.priority || a.type !== b.type) continue;

      if (a.type === 'weekly' && b.type === 'weekly') {
        const aRanges = a.intervals.flatMap(intervalWeekRanges);
        const bRanges = b.intervals.flatMap(intervalWeekRanges);
        const overlaps = aRanges.some((ra) => bRanges.some((rb) => rangesOverlap(ra, rb)));
        if (overlaps) {
          errors.push({ code: 'weekly_overlap', ruleIds: [a.id, b.id] });
        }
      } else if (a.type === 'date_range' && b.type === 'date_range') {
        const ra: [number, number] = [toEpochMs(a.startsAt), toEpochMs(a.endsAt)];
        const rb: [number, number] = [toEpochMs(b.startsAt), toEpochMs(b.endsAt)];
        if (rangesOverlap(ra, rb)) {
          errors.push({ code: 'date_range_overlap', ruleIds: [a.id, b.id] });
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
