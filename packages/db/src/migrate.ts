import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadDotEnvFile, loadEnv } from '@puntaqui/config';
import { createDatabase } from './client.js';

// Computed via path.join (not `new URL('../migrations', …)`) so bundlers that
// statically analyze URL imports don't try to resolve the folder.
const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export async function runMigrations(databaseUrl: string): Promise<void> {
  const handle = createDatabase(databaseUrl, { max: 1 });
  try {
    await migrate(handle.db, { migrationsFolder });
  } finally {
    await handle.close();
  }
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  loadDotEnvFile('../../.env');
  const env = loadEnv({ requireDatabase: true });
  const target = process.env.MIGRATE_TEST_DB === '1' ? env.testDatabaseUrl : env.databaseUrl;
  if (target === undefined) {
    throw new Error('No database URL available for migration');
  }
  runMigrations(target)
    .then(() => {
      console.log(`Migrations applied to ${new URL(target).pathname.slice(1)}`);
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
