import { and, eq, sql } from 'drizzle-orm';
import { schema, type Database } from '@puntaqui/db';

export type JobRow = typeof schema.jobs.$inferSelect;

const BASE_BACKOFF_MS = 30_000;
export const DEFAULT_LOCK_TIMEOUT_MS = 15 * 60 * 1000;

export function safeJobErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/postgres(?:ql)?:\/\/\S+/gi, '[database-url-redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .slice(0, 500);
}

export async function enqueueJob(
  db: Database,
  type: string,
  payload: Record<string, unknown>,
  runAt: Date = new Date(),
  options: { maxAttempts?: number; deduplicationKey?: string } = {},
): Promise<string> {
  const [row] = await db
    .insert(schema.jobs)
    .values({
      type,
      payload,
      runAt,
      maxAttempts: options.maxAttempts ?? 5,
      deduplicationKey: options.deduplicationKey,
    })
    .onConflictDoNothing()
    .returning({ id: schema.jobs.id });
  if (row !== undefined) return row.id;
  if (options.deduplicationKey !== undefined) {
    const [existing] = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(
        and(
          eq(schema.jobs.deduplicationKey, options.deduplicationKey),
          sql`${schema.jobs.status} IN ('queued', 'running')`,
        ),
      )
      .limit(1);
    if (existing !== undefined) return existing.id;
  }
  throw new Error('enqueue failed');
}

/** Return abandoned running jobs to the queue after a conservative timeout. */
export async function reclaimStaleJobs(
  db: Database,
  lockTimeoutMs = DEFAULT_LOCK_TIMEOUT_MS,
): Promise<number> {
  const cutoff = new Date(Date.now() - lockTimeoutMs);
  const rows = await db
    .update(schema.jobs)
    .set({
      status: 'queued',
      runAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: 'Recovered after worker lock timeout',
    })
    .where(
      and(
        eq(schema.jobs.status, 'running'),
        sql`${schema.jobs.lockedAt} IS NOT NULL AND ${schema.jobs.lockedAt} <= ${cutoff}`,
      ),
    )
    .returning({ id: schema.jobs.id });
  return rows.length;
}

/**
 * Claim the next due job with FOR UPDATE SKIP LOCKED so concurrent workers
 * never grab the same row. Claiming increments `attempts`.
 */
export async function claimNextJob(
  db: Database,
  workerId: string,
  options: { onStaleJobsReclaimed?: (count: number) => void } = {},
): Promise<JobRow | null> {
  const reclaimed = await reclaimStaleJobs(db);
  if (reclaimed > 0) options.onStaleJobsReclaimed?.(reclaimed);
  const result = await db.execute(sql`
    UPDATE jobs
    SET status = 'running', locked_at = now(), locked_by = ${workerId}, attempts = attempts + 1
    WHERE id = (
      SELECT id FROM jobs
      WHERE status = 'queued' AND run_at <= now()
      ORDER BY run_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, type, payload, status, run_at, attempts, max_attempts,
              locked_at, locked_by, last_error, created_at, finished_at
  `);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (row === undefined) return null;
  return {
    id: row.id,
    type: row.type,
    payload: row.payload,
    status: row.status,
    runAt: new Date(row.run_at as string),
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    lockedAt: row.locked_at !== null ? new Date(row.locked_at as string) : null,
    lockedBy: row.locked_by,
    lastError: row.last_error,
    createdAt: new Date(row.created_at as string),
    finishedAt: row.finished_at !== null ? new Date(row.finished_at as string) : null,
  } as JobRow;
}

export async function completeJob(db: Database, jobId: string): Promise<void> {
  await db
    .update(schema.jobs)
    .set({ status: 'done', finishedAt: new Date(), lockedAt: null, lockedBy: null })
    .where(eq(schema.jobs.id, jobId));
}

/** Bounded exponential backoff; permanently failing jobs stay visible. */
export async function failJob(db: Database, job: JobRow, error: unknown): Promise<void> {
  const message = safeJobErrorMessage(error);
  if (job.attempts >= job.maxAttempts) {
    await db
      .update(schema.jobs)
      .set({
        status: 'failed',
        lastError: message,
        finishedAt: new Date(),
        lockedAt: null,
        lockedBy: null,
      })
      .where(eq(schema.jobs.id, job.id));
    return;
  }
  const backoffMs = Math.min(BASE_BACKOFF_MS * 2 ** (job.attempts - 1), 60 * 60 * 1000);
  await db
    .update(schema.jobs)
    .set({
      status: 'queued',
      lastError: message,
      runAt: new Date(Date.now() + backoffMs),
      lockedAt: null,
      lockedBy: null,
    })
    .where(eq(schema.jobs.id, job.id));
}

export const RECURRING_JOBS: Array<{ type: string; everyMs: number }> = [
  // Hourly: aggregates today + yesterday (Rome), so late events are re-counted.
  { type: 'analytics.aggregate_day', everyMs: 60 * 60 * 1000 },
  // Daily retention sweep.
  { type: 'analytics.cleanup', everyMs: 24 * 60 * 60 * 1000 },
  // Daily expired-session cleanup; validation also deletes expired sessions on access.
  { type: 'auth.cleanup_sessions', everyMs: 24 * 60 * 60 * 1000 },
  // Daily cleanup for expired rate-limit buckets and one-time tokens.
  { type: 'security.cleanup_ephemeral', everyMs: 24 * 60 * 60 * 1000 },
  // Hourly dispatcher for pending and expired destination decisions.
  { type: 'safety.enqueue_due', everyMs: 60 * 60 * 1000 },
];

/** Guarantee one queued instance of every recurring job type. Idempotent. */
export async function ensureRecurringJobs(db: Database): Promise<void> {
  for (const recurring of RECURRING_JOBS) {
    await enqueueJob(db, recurring.type, {}, new Date(), {
      deduplicationKey: `recurring:${recurring.type}`,
    });
  }
}

/** After a recurring job finishes, queue its next occurrence. */
export async function scheduleNextOccurrence(db: Database, type: string): Promise<void> {
  const recurring = RECURRING_JOBS.find((job) => job.type === type);
  if (recurring === undefined) return;
  await enqueueJob(db, type, {}, new Date(Date.now() + recurring.everyMs), {
    deduplicationKey: `recurring:${type}`,
  });
}
