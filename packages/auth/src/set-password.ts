/**
 * CLI: set (or reset) an invited user's password without exposing it in argv,
 * process listings, logs, or shell history.
 *
 *   pnpm --filter @puntaqui/auth exec tsx src/set-password.ts <email>
 */
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { eq } from 'drizzle-orm';
import { loadDotEnvFile, loadEnv } from '@puntaqui/config';
import { createDatabase, schema } from '@puntaqui/db';
import { hashPassword } from './password.js';

async function readPassword(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    let input = '';
    for await (const chunk of process.stdin) input += String(chunk);
    return input.replace(/[\r\n]+$/, '');
  }

  const readline = createInterface({ input: process.stdin, output: process.stderr });
  const disabled = spawnSync('stty', ['-echo'], { stdio: ['inherit', 'inherit', 'inherit'] });
  if (disabled.status !== 0) {
    readline.close();
    throw new Error('Impossibile disabilitare la visualizzazione della password.');
  }
  try {
    return await readline.question(prompt);
  } finally {
    const restored = spawnSync('stty', ['echo'], { stdio: ['inherit', 'inherit', 'inherit'] });
    process.stderr.write('\n');
    readline.close();
    if (restored.status !== 0) {
      process.stderr.write('Attenzione: ripristina manualmente il terminale con `stty echo`.\n');
    }
  }
}

const [, , email] = process.argv;
if (email === undefined || process.argv.length !== 3) {
  console.error('Uso: tsx src/set-password.ts <email> (la password viene letta in modo nascosto)');
  process.exit(1);
}

const password = await readPassword('Nuova password: ');
if (password.length < 10) {
  console.error('La password deve contenere almeno 10 caratteri.');
  process.exit(1);
}

loadDotEnvFile('../../.env');
const env = loadEnv({ requireDatabase: true });
const handle = createDatabase(env.databaseUrl!, { max: 1 });
try {
  const passwordHash = await hashPassword(password);
  const updated = await handle.db.transaction(async (tx) => {
    const rows = await tx
      .update(schema.users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(schema.users.emailNormalized, email.toLowerCase()))
      .returning({ id: schema.users.id });
    const user = rows[0];
    if (user === undefined) return false;
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
    await tx.insert(schema.auditEvents).values({
      actorType: 'system',
      entityType: 'user',
      entityId: user.id,
      action: 'user.password_reset_admin',
      summary: { sessionsInvalidated: true },
    });
    return true;
  });
  if (!updated) {
    console.error('Utente non trovato.');
    process.exitCode = 1;
  } else {
    console.log('Password aggiornata e sessioni esistenti invalidate.');
  }
} finally {
  await handle.close();
}
