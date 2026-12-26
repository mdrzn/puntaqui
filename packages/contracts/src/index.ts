export {
  SAFETY_STATUSES,
  SMART_LINK_STATUSES,
  OVERRIDE_MODES,
  weeklyIntervalSchema,
  weeklyRuleSchema,
  dateRangeRuleSchema,
  routingRuleSchema,
  compiledDestinationSchema,
  manualOverrideSchema,
  compiledSmartLinkConfigSchema,
  COMPILED_CONFIG_SCHEMA_VERSION,
} from './compiled-config.js';
export type {
  SafetyStatus,
  SmartLinkStatus,
  OverrideMode,
  WeeklyInterval,
  WeeklyRule,
  DateRangeRule,
  RoutingRule,
  CompiledDestination,
  ManualOverride,
  CompiledSmartLinkConfig,
} from './compiled-config.js';
export { validateSlug } from './slug.js';
export type { SlugValidation } from './slug.js';
export type {
  RedirectReason,
  UnavailableReason,
  SkippedRule,
  UpcomingTransition,
  ResolutionResult,
} from './resolution.js';
