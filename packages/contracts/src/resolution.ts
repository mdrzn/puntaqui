export type RedirectReason =
  'manual_override' | 'date_range_rule' | 'weekly_rule' | 'default' | 'fallback_default';

export type UnavailableReason =
  | 'not_published'
  | 'paused'
  | 'archived'
  | 'safety_blocked'
  | 'billing_blocked'
  | 'no_eligible_destination';

export interface SkippedRule {
  ruleId: string;
  destinationId: string;
  cause: 'destination_ineligible';
}

export interface UpcomingTransition {
  /** ISO-8601 instant at which the resolved outcome changes. */
  at: string;
  /** Destination active from that instant, or null if the link becomes unavailable. */
  destinationId: string | null;
  reason: RedirectReason | UnavailableReason;
}

export type ResolutionResult =
  | {
      outcome: 'redirect';
      url: string;
      destinationId: string;
      destinationVersionId: string;
      ruleId: string | null;
      reason: RedirectReason;
      skippedRules: SkippedRule[];
      nextTransitions: UpcomingTransition[];
    }
  | {
      outcome: 'unavailable';
      reason: UnavailableReason;
      skippedRules: SkippedRule[];
      nextTransitions: UpcomingTransition[];
    };
