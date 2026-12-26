/** Explicit invite-beta procedure; email addresses are not secrets. */
import { eq } from 'drizzle-orm';
import { loadDotEnvFile, loadEnv } from '@puntaqui/config';
import { createDatabase, schema } from '@puntaqui/db';

const [, , rawEmail] = process.argv;
if (rawEmail === undefined || process.argv.length !== 3) {
  console.error('Uso: tsx src/verify-email.ts <email>');
  process.exit(1);
}
const email = rawEmail.trim().toLowerCase();

loadDotEnvFile('../../.env');
const env = loadEnv({ requireDatabase: true });
const handle = createDatabase(env.databaseUrl!, { max: 1 });
try {
  const verified = await handle.db.transaction(async (tx) => {
    const [user] = await tx
      .update(schema.users)
      .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.users.emailNormalized, email))
      .returning({ id: schema.users.id });
    if (user === undefined) return false;
    await tx.insert(schema.auditEvents).values({
      actorType: 'system',
      entityType: 'user',
      entityId: user.id,
      action: 'user.email_verify_admin',
      summary: { procedure: 'invite_beta_cli' },
    });
    return true;
  });
  if (!verified) {
    console.error('Utente non trovato.');
    process.exitCode = 1;
  } else {
    console.log('Email verificata per la beta su invito.');
  }
} finally {
  await handle.close();
}
