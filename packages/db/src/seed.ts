import { loadDotEnvFile, loadEnv } from '@puntaqui/config';
import { createDatabase } from './client.js';
import { seedRestaurantDemo } from './seed-data.js';

loadDotEnvFile('../../.env');
const env = loadEnv({ requireDatabase: true });
if (env.databaseUrl === undefined) throw new Error('DATABASE_URL missing');

const handle = createDatabase(env.databaseUrl, { max: 2 });
try {
  const result = await seedRestaurantDemo(handle.db, {
    freeHostname: env.freeRedirectHost,
    premiumHostname: env.premiumRedirectHost,
  });
  console.log(
    `Seeded restaurant demo: https://${env.premiumRedirectHost}/${result.slug} (smart link ${result.smartLinkId})`,
  );
} finally {
  await handle.close();
}
