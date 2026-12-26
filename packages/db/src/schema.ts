import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    emailNormalized: text('email_normalized').notNull().unique(),
    name: text('name'),
    passwordHash: text('password_hash'),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    status: text('status').notNull().default('active'),
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [check('users_status_check', sql`${table.status} IN ('active', 'suspended')`)],
);

// Opaque session tokens live in an HTTP-only cookie; only their SHA-256 hash
// is stored here.
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt),
  ],
);

// Hashed one-time tokens are scoped to a single purpose.
export const verificationTokens = pgTable(
  'verification_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    purpose: text('purpose').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'verification_tokens_purpose_check',
      sql`${table.purpose} IN ('email_verification', 'password_reset')`,
    ),
    index('verification_tokens_user_purpose_idx').on(table.userId, table.purpose),
    index('verification_tokens_expires_at_idx').on(table.expiresAt),
  ],
);

// Atomic fixed-window counters. Keys are namespaced HMACs; raw IPs and email
// addresses are never persisted here.
export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull().default(0),
    windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check('rate_limit_buckets_count_check', sql`${table.count} >= 0`),
    index('rate_limit_buckets_expires_at_idx').on(table.expiresAt),
  ],
);

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id),
    planCode: text('plan_code').notNull().default('gratis'),
    // 'active' | 'billing_blocked' | 'suspended'
    status: text('status').notNull().default('active'),
    defaultTimezone: text('default_timezone').notNull().default('Europe/Rome'),
    ...timestamps,
  },
  (table) => [
    check(
      'workspaces_plan_code_check',
      sql`${table.planCode} IN ('gratis', 'smart', 'pro', 'agency')`,
    ),
    check(
      'workspaces_status_check',
      sql`${table.status} IN ('active', 'billing_blocked', 'suspended')`,
    ),
    index('workspaces_owner_user_id_idx').on(table.ownerUserId),
  ],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    role: text('role').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('workspace_members_pk').on(table.workspaceId, table.userId),
    check('workspace_members_role_check', sql`${table.role} IN ('owner')`),
    index('workspace_members_user_id_idx').on(table.userId),
  ],
);

export const redirectHosts = pgTable(
  'redirect_hosts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hostname: text('hostname').notNull().unique(),
    // 'free_shared' | 'premium_shared' | 'custom'
    type: text('type').notNull(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id),
    status: text('status').notNull().default('active'),
    dnsVerifiedAt: timestamp('dns_verified_at', { withTimezone: true }),
    tlsStatus: text('tls_status'),
    ...timestamps,
  },
  (table) => [
    check(
      'redirect_hosts_type_check',
      sql`${table.type} IN ('free_shared', 'premium_shared', 'custom')`,
    ),
    check(
      'redirect_hosts_status_check',
      sql`${table.status} IN ('active', 'disabled', 'suspended')`,
    ),
    index('redirect_hosts_status_idx').on(table.status),
  ],
);

export const smartLinks = pgTable(
  'smart_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    redirectHostId: uuid('redirect_host_id')
      .notNull()
      .references(() => redirectHosts.id),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    timezone: text('timezone').notNull().default('Europe/Rome'),
    // 'draft' | 'published' | 'paused' | 'archived'
    status: text('status').notNull().default('draft'),
    defaultDestinationId: uuid('default_destination_id').references(
      (): AnyPgColumn => destinations.id,
    ),
    // Admin/safety suspension; a non-null value blocks all resolution.
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    compiledConfig: jsonb('compiled_config'),
    configRevision: integer('config_revision').notNull().default(0),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('smart_links_host_slug').on(table.redirectHostId, table.slug),
    check(
      'smart_links_status_check',
      sql`${table.status} IN ('draft', 'published', 'paused', 'archived')`,
    ),
    check('smart_links_config_revision_check', sql`${table.configRevision} >= 0`),
    index('smart_links_workspace_status_idx').on(table.workspaceId, table.status),
  ],
);

export const destinations = pgTable('destinations', {
  id: uuid('id').primaryKey().defaultRandom(),
  smartLinkId: uuid('smart_link_id')
    .notNull()
    .references(() => smartLinks.id),
  label: text('label').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  currentVersionId: uuid('current_version_id').references(
    (): AnyPgColumn => destinationVersions.id,
  ),
  ...timestamps,
});

// Destination URLs are immutable versions: editing a URL creates a new
// version so safety history and analytics keep their meaning.
export const destinationVersions = pgTable(
  'destination_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    destinationId: uuid('destination_id')
      .notNull()
      .references(() => destinations.id),
    originalUrl: text('original_url').notNull(),
    normalizedUrl: text('normalized_url').notNull(),
    finalUrl: text('final_url'),
    hostname: text('hostname').notNull(),
    redirectChain: jsonb('redirect_chain'),
    httpStatus: integer('http_status'),
    // 'pending' | 'safe' | 'unsafe' | 'review_required' | 'check_failed' | 'stale'
    safetyStatus: text('safety_status').notNull().default('pending'),
    safetyCheckedAt: timestamp('safety_checked_at', { withTimezone: true }),
    safetyExpiresAt: timestamp('safety_expires_at', { withTimezone: true }),
    healthCheckedAt: timestamp('health_checked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'destination_versions_safety_status_check',
      sql`${table.safetyStatus} IN ('pending', 'safe', 'unsafe', 'review_required', 'check_failed', 'stale')`,
    ),
    check(
      'destination_versions_http_status_check',
      sql`${table.httpStatus} IS NULL OR (${table.httpStatus} >= 100 AND ${table.httpStatus} <= 599)`,
    ),
    index('destination_versions_destination_created_idx').on(table.destinationId, table.createdAt),
    index('destination_versions_safety_expiry_idx').on(table.safetyStatus, table.safetyExpiresAt),
  ],
);

// Append-only provider/check history. The current immutable destination
// version also carries a denormalized decision summary for redirect lookup.
export const safetyChecks = pgTable(
  'safety_checks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    destinationId: uuid('destination_id')
      .notNull()
      .references(() => destinations.id),
    destinationVersionId: uuid('destination_version_id')
      .notNull()
      .references(() => destinationVersions.id),
    provider: text('provider').notNull(),
    status: text('status').notNull(),
    threatTypes: jsonb('threat_types').notNull().default([]),
    checkedUrlHash: text('checked_url_hash').notNull(),
    failureReason: text('failure_reason'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    responseMetadata: jsonb('response_metadata').notNull().default({}),
  },
  (table) => [
    check(
      'safety_checks_status_check',
      sql`${table.status} IN ('safe', 'unsafe', 'review_required', 'check_failed')`,
    ),
    index('safety_checks_version_checked_idx').on(table.destinationVersionId, table.checkedAt),
    index('safety_checks_status_checked_idx').on(table.status, table.checkedAt),
  ],
);

export const routingRules = pgTable(
  'routing_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    smartLinkId: uuid('smart_link_id')
      .notNull()
      .references(() => smartLinks.id),
    destinationId: uuid('destination_id')
      .notNull()
      .references(() => destinations.id),
    // 'weekly' | 'date_range'
    type: text('type').notNull(),
    priority: integer('priority').notNull().default(10),
    configuration: jsonb('configuration').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    ...timestamps,
  },
  (table) => [
    check('routing_rules_type_check', sql`${table.type} IN ('weekly', 'date_range')`),
    index('routing_rules_smart_link_id_idx').on(table.smartLinkId),
  ],
);

export const manualOverrides = pgTable(
  'manual_overrides',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    smartLinkId: uuid('smart_link_id')
      .notNull()
      .references(() => smartLinks.id),
    destinationId: uuid('destination_id')
      .notNull()
      .references(() => destinations.id),
    // 'active' | 'ended'
    status: text('status').notNull().default('active'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    // 'until_disabled' | 'until_instant' | 'until_next_rule'
    endingMode: text('ending_mode').notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [
    check('manual_overrides_status_check', sql`${table.status} IN ('active', 'ended')`),
    check(
      'manual_overrides_ending_mode_check',
      sql`${table.endingMode} IN ('until_disabled', 'until_instant', 'until_next_rule')`,
    ),
    check(
      'manual_overrides_ends_at_check',
      sql`(${table.endingMode} = 'until_instant' AND ${table.endsAt} IS NOT NULL) OR (${table.endingMode} <> 'until_instant' AND ${table.endsAt} IS NULL)`,
    ),
    uniqueIndex('manual_overrides_one_active_idx')
      .on(table.smartLinkId)
      .where(sql`${table.status} = 'active'`),
  ],
);

// Privacy-minimized scan events: no raw IPs, no full user-agent strings —
// only coarse families and a daily-rotating visitor hash (see PLAN §15).
export const scanEvents = pgTable(
  'scan_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    smartLinkId: uuid('smart_link_id')
      .notNull()
      .references(() => smartLinks.id),
    destinationId: uuid('destination_id').references(() => destinations.id),
    destinationVersionId: uuid('destination_version_id').references(() => destinationVersions.id),
    routingRuleId: uuid('routing_rule_id'),
    configRevision: integer('config_revision').notNull().default(0),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    countryCode: text('country_code'),
    deviceFamily: text('device_family').notNull().default('unknown'),
    osFamily: text('os_family').notNull().default('unknown'),
    browserFamily: text('browser_family').notNull().default('unknown'),
    referrerHostname: text('referrer_hostname'),
    visitorHash: text('visitor_hash'),
    // 'qr' | 'direct' | 'unknown'
    source: text('source').notNull().default('unknown'),
    isBot: boolean('is_bot').notNull().default(false),
  },
  (table) => [
    index('scan_events_link_time').on(table.smartLinkId, table.occurredAt),
    check('scan_events_config_revision_check', sql`${table.configRevision} >= 0`),
    check('scan_events_source_check', sql`${table.source} IN ('qr', 'direct', 'unknown')`),
  ],
);

export const dailyLinkStats = pgTable(
  'daily_link_stats',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    smartLinkId: uuid('smart_link_id')
      .notNull()
      .references(() => smartLinks.id),
    // Local Europe/Rome calendar day.
    day: date('day').notNull(),
    scans: integer('scans').notNull().default(0),
    estimatedUniqueVisitors: integer('estimated_unique_visitors').notNull().default(0),
    breakdowns: jsonb('breakdowns'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('daily_link_stats_link_day').on(table.smartLinkId, table.day)],
);

// Small PostgreSQL-backed job queue; the worker claims rows with
// FOR UPDATE SKIP LOCKED. Jobs must be idempotent.
export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: text('type').notNull(),
    deduplicationKey: text('deduplication_key'),
    payload: jsonb('payload').notNull().default({}),
    // 'queued' | 'running' | 'done' | 'failed'
    status: text('status').notNull().default('queued'),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lockedBy: text('locked_by'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    index('jobs_status_run_at').on(table.status, table.runAt),
    index('jobs_running_locked_at_idx').on(table.status, table.lockedAt),
    check('jobs_status_check', sql`${table.status} IN ('queued', 'running', 'done', 'failed')`),
    check('jobs_attempts_check', sql`${table.attempts} >= 0`),
    check('jobs_max_attempts_check', sql`${table.maxAttempts} > 0`),
    uniqueIndex('jobs_active_deduplication_key_idx')
      .on(table.deduplicationKey)
      .where(
        sql`${table.deduplicationKey} IS NOT NULL AND ${table.status} IN ('queued', 'running')`,
      ),
  ],
);

export const assets = pgTable(
  'assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    purpose: text('purpose').notNull(),
    originalFilename: text('original_filename').notNull(),
    storageName: text('storage_name').notNull().unique(),
    mediaType: text('media_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    checksum: text('checksum').notNull(),
    ...timestamps,
  },
  (table) => [
    check('assets_purpose_check', sql`${table.purpose} IN ('qr_logo')`),
    check('assets_byte_size_check', sql`${table.byteSize} > 0`),
    index('assets_workspace_purpose_idx').on(table.workspaceId, table.purpose),
  ],
);

// One default design per Smart Link for MVP; exports re-render from this
// configuration on demand.
export const qrDesigns = pgTable('qr_designs', {
  id: uuid('id').primaryKey().defaultRandom(),
  smartLinkId: uuid('smart_link_id')
    .notNull()
    .unique()
    .references(() => smartLinks.id),
  configuration: jsonb('configuration').notNull(),
  logoAssetId: uuid('logo_asset_id').references(() => assets.id),
  ...timestamps,
});

export const abuseReports = pgTable(
  'abuse_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    smartLinkId: uuid('smart_link_id').references(() => smartLinks.id),
    reporterEmail: text('reporter_email'),
    reason: text('reason').notNull(),
    details: text('details'),
    // 'open' | 'reviewing' | 'resolved' | 'dismissed'
    status: text('status').notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id),
  },
  (table) => [
    check(
      'abuse_reports_status_check',
      sql`${table.status} IN ('open', 'reviewing', 'resolved', 'dismissed')`,
    ),
    index('abuse_reports_status_created_idx').on(table.status, table.createdAt),
  ],
);

// Public access requests reviewed through the assisted onboarding workflow.
// The physical table retains its historical name to avoid a cosmetic migration.
export const accessRequests = pgTable('beta_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  businessName: text('business_name'),
  message: text('message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorType: text('actor_type').notNull(), // 'user' | 'system' | 'admin'
    actorUserId: uuid('actor_user_id').references(() => users.id),
    workspaceId: uuid('workspace_id').references(() => workspaces.id),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id'),
    action: text('action').notNull(),
    summary: jsonb('summary'),
    requestId: text('request_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('audit_events_actor_type_check', sql`${table.actorType} IN ('user', 'system', 'admin')`),
    index('audit_events_workspace_time_idx').on(table.workspaceId, table.occurredAt),
    index('audit_events_entity_idx').on(table.entityType, table.entityId),
  ],
);
