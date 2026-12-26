import { sql, type SQL } from 'drizzle-orm';

interface TruncatableDatabase {
  execute(query: SQL): Promise<unknown>;
}

/** Load a developer .env when present; CI and release validation use process env. */
export function loadOptionalEnvFile(url: URL): void {
  try {
    process.loadEnvFile(url);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

/** Wipe every application table between integration tests. */
export async function truncateAllTables(db: TruncatableDatabase): Promise<void> {
  await db.execute(sql`
    UPDATE smart_links SET default_destination_id = NULL;
    UPDATE destinations SET current_version_id = NULL;
    DELETE FROM verification_tokens;
    DELETE FROM rate_limit_buckets;
    DELETE FROM abuse_reports;
    DELETE FROM beta_requests;
    DELETE FROM qr_designs;
    DELETE FROM assets;
    DELETE FROM sessions;
    DELETE FROM scan_events;
    DELETE FROM daily_link_stats;
    DELETE FROM jobs;
    DELETE FROM audit_events;
    DELETE FROM manual_overrides;
    DELETE FROM routing_rules;
    DELETE FROM safety_checks;
    DELETE FROM destination_versions;
    DELETE FROM destinations;
    DELETE FROM smart_links;
    DELETE FROM redirect_hosts;
    DELETE FROM workspace_members;
    DELETE FROM workspaces;
    DELETE FROM users;
  `);
}

export function requireTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (url === undefined || url === '') {
    throw new Error(
      'TEST_DATABASE_URL is not set; integration tests need a disposable PostgreSQL database',
    );
  }
  const parsed = new URL(url);
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('TEST_DATABASE_URL must use PostgreSQL');
  }
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
    throw new Error('Refusing to run integration tests against a non-local PostgreSQL server');
  }
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!/(?:^test(?:[_-]|$)|[_-]test$)/i.test(databaseName)) {
    throw new Error(
      'Refusing to run integration tests unless the database is explicitly named test_* or *_test',
    );
  }
  if (process.env.DATABASE_URL !== undefined) {
    const production = new URL(process.env.DATABASE_URL);
    if (
      production.hostname === parsed.hostname &&
      production.port === parsed.port &&
      production.pathname === parsed.pathname
    ) {
      throw new Error('TEST_DATABASE_URL must not point to DATABASE_URL');
    }
  }
  return url;
}
