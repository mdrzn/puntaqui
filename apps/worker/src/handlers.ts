import { createHash } from 'node:crypto';
import { and, desc, eq, lte, ne, or, sql } from 'drizzle-orm';
import { ANALYTICS_TIMEZONE, romeDay } from '@puntaqui/analytics';
import { recompileSmartLink, schema, type Database } from '@puntaqui/db';
import type { DestinationSafetyResult } from '@puntaqui/security';

const SAFE_DECISION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const KNOWN_SAFE_GRACE_MS = SAFE_DECISION_TTL_MS + 72 * 60 * 60 * 1000;
const FAILED_RETRY_MS = 6 * 60 * 60 * 1000;

/**
 * Upsert daily_link_stats for one Europe/Rome calendar day. Bots are excluded
 * from every figure; uniques are estimated from the rotating visitor hash.
 */
async function aggregateDay(db: Database, day: string): Promise<void> {
  const totals = await db.execute(sql`
    SELECT smart_link_id,
           count(*)::int AS scans,
           count(DISTINCT visitor_hash)::int AS uniques
    FROM scan_events
    WHERE NOT is_bot
      AND (occurred_at AT TIME ZONE ${ANALYTICS_TIMEZONE})::date = ${day}::date
    GROUP BY smart_link_id
  `);

  for (const row of totals.rows as Array<{
    smart_link_id: string;
    scans: number;
    uniques: number;
  }>) {
    const breakdownFor = async (column: 'source' | 'device_family' | 'destination_id') => {
      const result = await db.execute(sql`
        SELECT ${sql.raw(column)}::text AS key, count(*)::int AS scans
        FROM scan_events
        WHERE NOT is_bot
          AND smart_link_id = ${row.smart_link_id}
          AND (occurred_at AT TIME ZONE ${ANALYTICS_TIMEZONE})::date = ${day}::date
          AND ${sql.raw(column)} IS NOT NULL
        GROUP BY ${sql.raw(column)}
      `);
      return Object.fromEntries(
        (result.rows as Array<{ key: string; scans: number }>).map((r) => [r.key, r.scans]),
      );
    };

    const breakdowns = {
      bySource: await breakdownFor('source'),
      byDevice: await breakdownFor('device_family'),
      byDestination: await breakdownFor('destination_id'),
    };

    await db
      .insert(schema.dailyLinkStats)
      .values({
        smartLinkId: row.smart_link_id,
        day,
        scans: row.scans,
        estimatedUniqueVisitors: row.uniques,
        breakdowns,
      })
      .onConflictDoUpdate({
        target: [schema.dailyLinkStats.smartLinkId, schema.dailyLinkStats.day],
        set: {
          scans: row.scans,
          estimatedUniqueVisitors: row.uniques,
          breakdowns,
          updatedAt: new Date(),
        },
      });
  }
}

/** Aggregate today and yesterday (Rome) so late-arriving events are counted. */
export async function aggregateRecentDays(db: Database): Promise<void> {
  const now = Date.now();
  const today = romeDay(new Date(now));
  const yesterday = romeDay(new Date(now - 24 * 60 * 60 * 1000));
  await aggregateDay(db, yesterday);
  await aggregateDay(db, today);
}

/** Retention sweep: raw privacy-minimized events keep for `retentionDays`. */
export async function cleanupOldEvents(db: Database, retentionDays = 90): Promise<number> {
  const events = await db.execute(sql`
    DELETE FROM scan_events
    WHERE occurred_at < now() - make_interval(days => ${retentionDays})
  `);
  await db.execute(sql`
    DELETE FROM jobs
    WHERE status IN ('done', 'failed') AND finished_at < now() - interval '7 days'
  `);
  return events.rowCount ?? 0;
}

/** Remove expired login sessions that are never presented again. */
export async function cleanupExpiredSessions(db: Database): Promise<number> {
  const result = await db.execute(sql`
    DELETE FROM sessions
    WHERE expires_at <= now()
  `);
  return result.rowCount ?? 0;
}

export async function cleanupEphemeralSecurityRows(db: Database): Promise<{
  rateLimitBuckets: number;
  verificationTokens: number;
}> {
  const buckets = await db.execute(sql`DELETE FROM rate_limit_buckets WHERE expires_at <= now()`);
  const tokens = await db.execute(sql`
    DELETE FROM verification_tokens
    WHERE expires_at <= now()
       OR (used_at IS NOT NULL AND used_at <= now() - interval '7 days')
  `);
  return {
    rateLimitBuckets: buckets.rowCount ?? 0,
    verificationTokens: tokens.rowCount ?? 0,
  };
}

interface SafetyPayload {
  destinationId: string;
  destinationVersionId: string;
}

export type DestinationChecker = (
  url: string,
  context: { recurring: boolean },
) => Promise<DestinationSafetyResult>;

function safetyPayload(value: unknown): SafetyPayload {
  if (typeof value !== 'object' || value === null) throw new Error('invalid safety payload');
  const payload = value as Record<string, unknown>;
  if (
    typeof payload.destinationId !== 'string' ||
    typeof payload.destinationVersionId !== 'string'
  ) {
    throw new Error('invalid safety payload');
  }
  return {
    destinationId: payload.destinationId,
    destinationVersionId: payload.destinationVersionId,
  };
}

/** Persist one immutable-version decision and refresh redirect configuration. */
export async function processDestinationSafetyCheck(
  db: Database,
  payloadValue: unknown,
  checker: DestinationChecker,
  now = new Date(),
): Promise<void> {
  const payload = safetyPayload(payloadValue);
  const [version] = await db
    .select({
      id: schema.destinationVersions.id,
      destinationId: schema.destinationVersions.destinationId,
      normalizedUrl: schema.destinationVersions.normalizedUrl,
      previousFinalUrl: schema.destinationVersions.finalUrl,
      previousHostname: schema.destinationVersions.hostname,
      previousRedirectChain: schema.destinationVersions.redirectChain,
      previousHttpStatus: schema.destinationVersions.httpStatus,
      previousStatus: schema.destinationVersions.safetyStatus,
      previousCheckedAt: schema.destinationVersions.safetyCheckedAt,
      currentVersionId: schema.destinations.currentVersionId,
      smartLinkId: schema.destinations.smartLinkId,
      enabled: schema.destinations.enabled,
      linkStatus: schema.smartLinks.status,
    })
    .from(schema.destinationVersions)
    .innerJoin(
      schema.destinations,
      eq(schema.destinationVersions.destinationId, schema.destinations.id),
    )
    .innerJoin(schema.smartLinks, eq(schema.destinations.smartLinkId, schema.smartLinks.id))
    .where(
      and(
        eq(schema.destinationVersions.id, payload.destinationVersionId),
        eq(schema.destinationVersions.destinationId, payload.destinationId),
      ),
    )
    .limit(1);
  if (version === undefined) throw new Error('destination version not found');
  if (
    version.currentVersionId !== version.id ||
    !version.enabled ||
    version.linkStatus === 'archived'
  )
    return;

  const result = await checker(version.normalizedUrl, {
    recurring:
      version.previousCheckedAt !== null &&
      (version.previousStatus === 'safe' || version.previousStatus === 'stale'),
  });
  const previousSafeAge =
    version.previousStatus === 'safe' && version.previousCheckedAt !== null
      ? now.getTime() - version.previousCheckedAt.getTime()
      : Number.POSITIVE_INFINITY;

  let storedStatus: 'safe' | 'unsafe' | 'review_required' | 'check_failed' | 'stale';
  let checkedAt: Date | null = now;
  let expiresAt: Date;
  let retainPreviousNetworkResult = false;
  if (result.status === 'safe') {
    storedStatus = 'safe';
    const policyExpiry = new Date(now.getTime() + SAFE_DECISION_TTL_MS);
    expiresAt =
      result.providerExpiresAt !== null && result.providerExpiresAt < policyExpiry
        ? result.providerExpiresAt
        : policyExpiry;
  } else if (result.status === 'check_failed' && previousSafeAge <= KNOWN_SAFE_GRACE_MS) {
    // Temporary provider/network outage: retain only a recent known-safe
    // decision, with bounded retries and three days of grace after the weekly TTL.
    storedStatus = 'safe';
    retainPreviousNetworkResult = true;
    checkedAt = version.previousCheckedAt;
    expiresAt = new Date(
      Math.min(
        now.getTime() + FAILED_RETRY_MS,
        version.previousCheckedAt!.getTime() + KNOWN_SAFE_GRACE_MS,
      ),
    );
  } else if (
    result.status === 'check_failed' &&
    (version.previousStatus === 'safe' || version.previousStatus === 'stale')
  ) {
    storedStatus = 'stale';
    checkedAt = version.previousCheckedAt;
    expiresAt = new Date(now.getTime() + FAILED_RETRY_MS);
  } else {
    storedStatus = result.status;
    expiresAt = new Date(
      now.getTime() + (result.status === 'check_failed' ? FAILED_RETRY_MS : SAFE_DECISION_TTL_MS),
    );
  }

  await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(schema.destinations)
      .where(eq(schema.destinations.id, version.destinationId))
      .for('update');
    if (!current?.enabled || current.currentVersionId !== version.id) return;
    const [previous] = await tx
      .select({
        status: schema.safetyChecks.status,
        metadata: schema.safetyChecks.responseMetadata,
      })
      .from(schema.safetyChecks)
      .where(eq(schema.safetyChecks.destinationVersionId, version.id))
      .orderBy(desc(schema.safetyChecks.checkedAt))
      .limit(1);
    const [check] = await tx
      .insert(schema.safetyChecks)
      .values({
        destinationId: version.destinationId,
        destinationVersionId: version.id,
        provider: 'google_web_risk+ssrf_v1',
        status: result.status,
        threatTypes: result.threatTypes,
        checkedUrlHash: createHash('sha256').update(version.normalizedUrl).digest('hex'),
        failureReason: result.reason,
        checkedAt: now,
        expiresAt,
        responseMetadata: {
          finalUrl: result.finalUrl,
          hostname: result.hostname,
          httpStatus: result.httpStatus,
          redirectHops: result.redirectChain.length,
        },
      })
      .returning({ id: schema.safetyChecks.id });
    const lastHttp = (previous?.metadata as { httpStatus?: number } | null)?.httpStatus ?? 0;
    const failing = result.status !== 'safe' || (result.httpStatus ?? 0) >= 400;
    const newlyBlocked = version.previousStatus === 'safe' && storedStatus !== 'safe';
    if (
      check &&
      version.linkStatus === 'published' &&
      (newlyBlocked || (failing && (!previous || (previous.status === 'safe' && lastHttp < 400))))
    ) {
      await tx
        .insert(schema.jobs)
        .values({
          type: 'destination.notify',
          payload: { checkId: check.id },
          deduplicationKey: 'notify:' + check.id,
        })
        .onConflictDoNothing();
    }
    await tx
      .update(schema.destinationVersions)
      .set({
        finalUrl: retainPreviousNetworkResult ? version.previousFinalUrl : result.finalUrl,
        hostname: retainPreviousNetworkResult
          ? version.previousHostname
          : (result.hostname ?? version.previousHostname),
        redirectChain: retainPreviousNetworkResult
          ? version.previousRedirectChain
          : result.redirectChain,
        httpStatus: retainPreviousNetworkResult ? version.previousHttpStatus : result.httpStatus,
        safetyStatus: storedStatus,
        safetyCheckedAt: checkedAt,
        safetyExpiresAt: expiresAt,
        healthCheckedAt: now,
      })
      .where(eq(schema.destinationVersions.id, version.id));
    if (version.currentVersionId === version.id) {
      await recompileSmartLink(tx as unknown as Database, version.smartLinkId);
    }
  });

  // A failed provider/network decision is already persisted with a retry
  // deadline. Completing the queue job prevents the generic job backoff from
  // issuing several paid provider lookups for the same failure.
}

/** Queue current pending/expired versions. Exact expiry also lives in the
 * compiled config, so a delayed worker can never extend a stale redirect. */
export async function enqueueDueSafetyChecks(db: Database, now = new Date()): Promise<number> {
  const due = await db
    .select({
      destinationId: schema.destinations.id,
      destinationVersionId: schema.destinationVersions.id,
    })
    .from(schema.destinations)
    .innerJoin(
      schema.destinationVersions,
      eq(schema.destinations.currentVersionId, schema.destinationVersions.id),
    )
    .innerJoin(schema.smartLinks, eq(schema.destinations.smartLinkId, schema.smartLinks.id))
    .where(
      and(
        ne(schema.smartLinks.status, 'archived'),
        eq(schema.destinations.enabled, true),
        or(
          eq(schema.destinationVersions.safetyStatus, 'pending'),
          lte(schema.destinationVersions.safetyExpiresAt, now),
          and(
            eq(schema.destinationVersions.safetyStatus, 'safe'),
            eq(
              schema.destinationVersions.healthCheckedAt,
              schema.destinationVersions.safetyCheckedAt,
            ),
            lte(
              schema.destinationVersions.safetyExpiresAt,
              new Date(now.getTime() + 2 * 60 * 60 * 1000),
            ),
          ),
        ),
      ),
    );
  let queued = 0;
  for (const row of due) {
    const inserted = await db
      .insert(schema.jobs)
      .values({
        type: 'destination.safety_check',
        payload: row,
        deduplicationKey: `safety:${row.destinationVersionId}`,
        maxAttempts: 1,
      })
      .onConflictDoNothing()
      .returning({ id: schema.jobs.id });
    queued += inserted.length;
  }
  return queued;
}
