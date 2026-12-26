import { reserveSafetyLookup, type Database } from '@puntaqui/db';
import type { WebRiskProvider, WebRiskDecision } from '@puntaqui/security';

/** Short shared lookup cache; network/DNS checks still run on every destination. */
export class BudgetedWebRisk {
  private readonly cache = new Map<string, { decision: WebRiskDecision; until: number }>();
  constructor(
    private readonly db: Database,
    private readonly provider: WebRiskProvider,
  ) {}

  forCheck(recurring: boolean): WebRiskProvider {
    return {
      checkUrl: async (url) => {
        const cached = this.cache.get(url);
        if (cached !== undefined && cached.until > Date.now()) return cached.decision;
        this.cache.delete(url);
        if (!(await reserveSafetyLookup(this.db, recurring ? 'recurring' : 'new'))) {
          throw new Error('web_risk_budget_exhausted');
        }
        const decision = await this.provider.checkUrl(url);
        // Never cache failures. Respect any shorter expiry returned by Google.
        const until = Math.min(
          Date.now() + 15 * 60 * 1000,
          decision.expiresAt?.getTime() ?? Infinity,
        );
        if (this.cache.size >= 1000) this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(url, { decision, until });
        return decision;
      },
    };
  }
}
