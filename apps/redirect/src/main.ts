import { loadDotEnvFile, loadEnv } from '@puntaqui/config';
import { createDatabase } from '@puntaqui/db';
import { buildApp } from './app.js';
import { PgEventSink } from './event-sink.js';

loadDotEnvFile('../../.env');
const env = loadEnv({ requireDatabase: true });
if (env.databaseUrl === undefined) throw new Error('DATABASE_URL missing');

function safeError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error))
    .replace(/postgres(?:ql)?:\/\/\S+/gi, '[database-url-redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .slice(0, 500);
}

const handle = createDatabase(env.databaseUrl, { max: 10 });
const eventSink = new PgEventSink(handle.db, {
  onError: (error) => {
    process.stderr.write(
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        service: 'puntaqui-redirect',
        event: 'scan_event_flush_failed',
        error: safeError(error),
      })}\n`,
    );
  },
});
const app = await buildApp({
  db: handle.db,
  eventSink,
  logger: true,
  ...(env.ipHashSecret !== undefined ? { ipHashSecret: env.ipHashSecret } : {}),
});

const close = async () => {
  await app.close();
  await eventSink.close();
  await handle.close();
  process.exit(0);
};
process.on('SIGINT', () => void close());
process.on('SIGTERM', () => void close());

// Never bind to 0.0.0.0: Apache proxies the public hosts to this port.
await app.listen({ host: '127.0.0.1', port: env.redirectPort });
app.log.info(`puntaqui-redirect listening on 127.0.0.1:${env.redirectPort}`);
