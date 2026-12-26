import { createDatabase, type Database, type DatabaseHandle } from '@puntaqui/db';
import { loadEnv } from '@puntaqui/config';

// One pool per server process, survives dev-mode module reloads.
const globalStore = globalThis as unknown as { __puntaquiDb?: DatabaseHandle };

export function getDb(): Database {
  if (globalStore.__puntaquiDb === undefined) {
    const env = loadEnv({ requireDatabase: true });
    if (env.databaseUrl === undefined) throw new Error('DATABASE_URL missing');
    globalStore.__puntaquiDb = createDatabase(env.databaseUrl, { max: 10 });
  }
  return globalStore.__puntaquiDb.db;
}
