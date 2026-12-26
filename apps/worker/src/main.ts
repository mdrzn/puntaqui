import { notifyOwner } from './notify.js';
import { hostname } from 'node:os';
import { loadDotEnvFile, loadEnv } from '@puntaqui/config';
import { createDatabase, type Database } from '@puntaqui/db';
import { checkDestinationSafety, GoogleWebRiskProvider } from '@puntaqui/security';
import { BudgetedWebRisk } from './web-risk.js';
import {
  aggregateRecentDays,
  cleanupEphemeralSecurityRows,
  cleanupExpiredSessions,
  cleanupOldEvents,
  enqueueDueSafetyChecks,
  processDestinationSafetyCheck,
} from './handlers.js';
import {
  claimNextJob,
  completeJob,
  ensureRecurringJobs,
  failJob,
  safeJobErrorMessage,
  scheduleNextOccurrence,
} from './queue.js';

loadDotEnvFile('../../.env');
const env = loadEnv({ requireDatabase: true });
if (env.databaseUrl === undefined) throw new Error('DATABASE_URL missing');

const handle = createDatabase(env.databaseUrl, { max: 3 });
const workerId = `${hostname()}:${process.pid}`;
const POLL_MS = 5_000;
const ENSURE_RECURRING_MS = 10 * 60 * 1000;

type Handler = (db: Database, payload: unknown) => Promise<void>;

function log(
  level: 'info' | 'error',
  event: string,
  fields: Record<string, string | number | boolean> = {},
): void {
  const line = `${JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    service: 'puntaqui-worker',
    event,
    ...fields,
  })}\n`;
  (level === 'error' ? process.stderr : process.stdout).write(line);
}

const webRisk = new BudgetedWebRisk(handle.db, new GoogleWebRiskProvider(env.googleWebRiskApiKey));
const handlers: Record<string, Handler> = {
  'analytics.aggregate_day': (db) => aggregateRecentDays(db),
  'analytics.cleanup': async (db) => {
    const removed = await cleanupOldEvents(db);
    if (removed > 0) log('info', 'retention_cleanup', { removed });
  },
  'auth.cleanup_sessions': async (db) => {
    const removed = await cleanupExpiredSessions(db);
    if (removed > 0) log('info', 'session_cleanup', { removed });
  },
  'security.cleanup_ephemeral': async (db) => {
    const removed = await cleanupEphemeralSecurityRows(db);
    if (removed.rateLimitBuckets + removed.verificationTokens > 0) {
      log('info', 'security_cleanup', {
        rate_limit_buckets: removed.rateLimitBuckets,
        verification_tokens: removed.verificationTokens,
      });
    }
  },
  'safety.enqueue_due': async (db) => {
    const queued = await enqueueDueSafetyChecks(db);
    if (queued > 0) log('info', 'safety_checks_queued', { queued });
  },
  'destination.notify': notifyOwner,
  'destination.safety_check': (db, payload) =>
    processDestinationSafetyCheck(db, payload, (url, context) =>
      checkDestinationSafety(url, {
        webRisk: webRisk.forCheck(context.recurring),
      }),
    ),
};

let running = true;
const shutdown = async () => {
  running = false;
  await handle.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

log('info', 'worker_started', { worker_id: workerId });
let lastEnsure = 0;
while (running) {
  try {
    if (Date.now() - lastEnsure > ENSURE_RECURRING_MS) {
      await ensureRecurringJobs(handle.db);
      lastEnsure = Date.now();
    }

    const job = await claimNextJob(handle.db, workerId, {
      onStaleJobsReclaimed: (count) => log('info', 'stale_jobs_reclaimed', { count }),
    });
    if (job === null) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      continue;
    }

    const handler = handlers[job.type];
    try {
      if (handler === undefined) {
        throw new Error(`No handler for job type ${job.type}`);
      }
      await handler(handle.db, job.payload);
      await completeJob(handle.db, job.id);
      await scheduleNextOccurrence(handle.db, job.type);
    } catch (error) {
      log('error', 'job_failed', {
        job_id: job.id,
        job_type: job.type,
        attempt: job.attempts,
        error: safeJobErrorMessage(error),
      });
      await failJob(handle.db, job, error);
    }
  } catch (error) {
    log('error', 'worker_loop_error', { error: safeJobErrorMessage(error) });
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
