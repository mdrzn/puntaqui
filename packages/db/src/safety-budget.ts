import { sql } from 'drizzle-orm';
import type { Database } from './client.js';

export const SAFETY_BUDGET = { new: 20_000, recurring: 60_000 } as const;
export type SafetyBudgetKind = keyof typeof SAFETY_BUDGET;

function windowFor(now: Date) {
  const month = now.toISOString().slice(0, 7);
  const expires = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { month, expires };
}

/** Reserve before sending: failed HTTP attempts also consume provider capacity. */
export async function reserveSafetyLookup(db: Database, kind: SafetyBudgetKind, now = new Date()) {
  const { month, expires } = windowFor(now);
  const key = `web-risk:${month}:${kind}`;
  const result = await db.execute(sql`
    INSERT INTO rate_limit_buckets (key, count, window_started_at, expires_at)
    VALUES (${key}, 1, ${now}, ${expires})
    ON CONFLICT (key) DO UPDATE SET count = rate_limit_buckets.count + 1
    WHERE rate_limit_buckets.count < ${SAFETY_BUDGET[kind]}
    RETURNING count
  `);
  return result.rows.length === 1;
}

export async function getSafetyBudget(db: Database, now = new Date()) {
  const { month, expires } = windowFor(now);
  const keys = { new: `web-risk:${month}:new`, recurring: `web-risk:${month}:recurring` };
  const result = await db.execute(sql`
    SELECT key, count FROM rate_limit_buckets WHERE key IN (${keys.new}, ${keys.recurring})
  `);
  const counts = new Map(result.rows.map((row) => [String(row.key), Number(row.count)]));
  return {
    month,
    resetsAt: expires,
    new: { used: counts.get(keys.new) ?? 0, limit: SAFETY_BUDGET.new },
    recurring: { used: counts.get(keys.recurring) ?? 0, limit: SAFETY_BUDGET.recurring },
  };
}

export async function hasNewDestinationCapacity(db: Database) {
  const budget = await getSafetyBudget(db);
  // Leave space to finish already accepted work, including final-URL checks.
  return budget.new.used < 18_000;
}
