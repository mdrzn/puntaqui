import { z } from 'zod';
import {
  COMPILED_CONFIG_SCHEMA_VERSION,
  compiledSmartLinkConfigSchema,
  weeklyIntervalSchema,
  type CompiledSmartLinkConfig,
  type RoutingRule,
  type SafetyStatus,
  type SmartLinkStatus,
} from '@puntaqui/contracts';

const weeklyConfigurationSchema = z.object({
  schemaVersion: z.literal(1),
  intervals: z.array(weeklyIntervalSchema).min(1),
});

const dateRangeConfigurationSchema = z.object({
  schemaVersion: z.literal(1),
  startsAt: z.string(),
  endsAt: z.string(),
});

export interface CompileInput {
  smartLink: {
    id: string;
    configRevision: number;
    status: string;
    timezone: string;
    defaultDestinationId: string | null;
    suspendedAt: Date | null;
  };
  workspaceStatus: string;
  destinations: Array<{
    id: string;
    label: string;
    enabled: boolean;
    version: {
      id: string;
      normalizedUrl: string;
      safetyStatus: string;
      safetyExpiresAt: Date | null;
    } | null;
  }>;
  rules: Array<{
    id: string;
    destinationId: string;
    type: string;
    priority: number;
    enabled: boolean;
    configuration: unknown;
  }>;
  manualOverride: {
    destinationId: string;
    endingMode: string;
    startedAt: Date;
    endsAt: Date | null;
  } | null;
}

/**
 * Turn database rows into the redirect-ready compiled configuration stored on
 * `smart_links.compiled_config`. The output is validated against the shared
 * contract so the redirect service can trust what it reads.
 */
export function compileSmartLink(input: CompileInput): CompiledSmartLinkConfig {
  const destinations: CompiledSmartLinkConfig['destinations'] = {};
  for (const destination of input.destinations) {
    if (destination.version === null) {
      continue; // Never published a URL yet: nothing to redirect to.
    }
    destinations[destination.id] = {
      id: destination.id,
      label: destination.label,
      enabled: destination.enabled,
      versionId: destination.version.id,
      url: destination.version.normalizedUrl,
      safetyStatus: destination.version.safetyStatus as SafetyStatus,
      safetyExpiresAt: destination.version.safetyExpiresAt?.toISOString() ?? null,
    };
  }

  const rules: RoutingRule[] = input.rules
    .filter((rule) => rule.enabled)
    .map((rule) => {
      if (rule.type === 'weekly') {
        const configuration = weeklyConfigurationSchema.parse(rule.configuration);
        return {
          id: rule.id,
          type: 'weekly' as const,
          destinationId: rule.destinationId,
          priority: rule.priority,
          intervals: configuration.intervals,
        };
      }
      if (rule.type === 'date_range') {
        const configuration = dateRangeConfigurationSchema.parse(rule.configuration);
        return {
          id: rule.id,
          type: 'date_range' as const,
          destinationId: rule.destinationId,
          priority: rule.priority,
          startsAt: configuration.startsAt,
          endsAt: configuration.endsAt,
        };
      }
      throw new Error(`Unknown routing rule type: ${rule.type}`);
    });

  const config: CompiledSmartLinkConfig = {
    schemaVersion: COMPILED_CONFIG_SCHEMA_VERSION,
    smartLinkId: input.smartLink.id,
    configRevision: input.smartLink.configRevision,
    status: input.smartLink.status as SmartLinkStatus,
    safetyBlocked: input.smartLink.suspendedAt !== null || input.workspaceStatus === 'suspended',
    billingBlocked: input.workspaceStatus === 'billing_blocked',
    timezone: input.smartLink.timezone,
    defaultDestinationId: input.smartLink.defaultDestinationId,
    destinations,
    manualOverride:
      input.manualOverride === null
        ? null
        : {
            destinationId: input.manualOverride.destinationId,
            mode: input.manualOverride.endingMode as
              'until_disabled' | 'until_instant' | 'until_next_rule',
            startedAt: input.manualOverride.startedAt.toISOString(),
            endsAt: input.manualOverride.endsAt?.toISOString() ?? null,
          },
    rules,
  };

  return compiledSmartLinkConfigSchema.parse(config);
}
