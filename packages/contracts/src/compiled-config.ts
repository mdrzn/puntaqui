import { z } from 'zod';

export const COMPILED_CONFIG_SCHEMA_VERSION = 1;

export const SAFETY_STATUSES = [
  'pending',
  'safe',
  'unsafe',
  'review_required',
  'check_failed',
  'stale',
] as const;
export type SafetyStatus = (typeof SAFETY_STATUSES)[number];

export const SMART_LINK_STATUSES = ['draft', 'published', 'paused', 'archived'] as const;
export type SmartLinkStatus = (typeof SMART_LINK_STATUSES)[number];

export const OVERRIDE_MODES = ['until_disabled', 'until_instant', 'until_next_rule'] as const;
export type OverrideMode = (typeof OVERRIDE_MODES)[number];

const isoInstant = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), { message: 'must be an ISO-8601 instant' });

// Local wall-clock time, "HH:MM". "24:00" is allowed as an exclusive end of day.
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const timeOfDayEnd = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/);

// Intervals are start-inclusive, end-exclusive, expressed in the Smart Link's
// IANA timezone. `end <= start` (except "24:00") means the interval crosses
// midnight into the following day. `end === start` is rejected as ambiguous.
export const weeklyIntervalSchema = z
  .object({
    day: z.number().int().min(1).max(7), // ISO weekday: 1 = Monday … 7 = Sunday
    start: timeOfDay,
    end: timeOfDayEnd,
  })
  .refine((interval) => interval.start !== interval.end, {
    message: 'interval start and end must differ',
  });
export type WeeklyInterval = z.infer<typeof weeklyIntervalSchema>;

export const weeklyRuleSchema = z.object({
  id: z.string().min(1),
  type: z.literal('weekly'),
  destinationId: z.string().min(1),
  priority: z.number().int(),
  intervals: z.array(weeklyIntervalSchema).min(1),
});
export type WeeklyRule = z.infer<typeof weeklyRuleSchema>;

export const dateRangeRuleSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal('date_range'),
    destinationId: z.string().min(1),
    priority: z.number().int(),
    startsAt: isoInstant,
    endsAt: isoInstant,
  })
  .refine((rule) => Date.parse(rule.startsAt) < Date.parse(rule.endsAt), {
    message: 'startsAt must be before endsAt',
  });
export type DateRangeRule = z.infer<typeof dateRangeRuleSchema>;

export const routingRuleSchema = z.union([weeklyRuleSchema, dateRangeRuleSchema]);
export type RoutingRule = z.infer<typeof routingRuleSchema>;

export const compiledDestinationSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  enabled: z.boolean(),
  versionId: z.string().min(1),
  url: z.string().url(),
  safetyStatus: z.enum(SAFETY_STATUSES),
  safetyExpiresAt: isoInstant.nullable(),
});
export type CompiledDestination = z.infer<typeof compiledDestinationSchema>;

export const manualOverrideSchema = z.object({
  destinationId: z.string().min(1),
  mode: z.enum(OVERRIDE_MODES),
  startedAt: isoInstant,
  endsAt: isoInstant.nullable(),
});
export type ManualOverride = z.infer<typeof manualOverrideSchema>;

export const compiledSmartLinkConfigSchema = z.object({
  schemaVersion: z.literal(COMPILED_CONFIG_SCHEMA_VERSION),
  smartLinkId: z.string().min(1),
  // Defaults to zero so configurations compiled before revision tracking
  // remain readable and fail safely into the historical baseline bucket.
  configRevision: z.number().int().nonnegative().default(0),
  status: z.enum(SMART_LINK_STATUSES),
  safetyBlocked: z.boolean(),
  billingBlocked: z.boolean(),
  timezone: z.string().min(1),
  defaultDestinationId: z.string().nullable(),
  destinations: z.record(compiledDestinationSchema),
  manualOverride: manualOverrideSchema.nullable(),
  rules: z.array(routingRuleSchema),
});
export type CompiledSmartLinkConfig = z.infer<typeof compiledSmartLinkConfigSchema>;
