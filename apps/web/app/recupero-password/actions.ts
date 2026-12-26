'use server';
import { after } from 'next/server';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { schema } from '@puntaqui/db';
import { loadEnv } from '@puntaqui/config';
import { applyPasswordReset, issuePasswordReset } from '@puntaqui/auth';
import { allowRateLimitedAction, requestIpSubject } from '@/lib/rate-limit';
import { getDb } from '@/lib/db';

export async function requestReset(form: FormData) {
  const email = String(form.get('email') ?? '')
    .trim()
    .toLowerCase();
  const db = getDb();
  const allowed = await allowRateLimitedAction(db, [
    { namespace: 'reset-ip', subject: await requestIpSubject(), limit: 10, windowMs: 3600000 },
    { namespace: 'reset-account', subject: email, limit: 3, windowMs: 3600000 },
  ]);
  if (allowed && email.length <= 200)
    after(async () => {
      const { emailProviderApiKey, emailFrom, appBaseUrl } = loadEnv();
      if (!emailProviderApiKey || !emailFrom || !appBaseUrl) {
        console.error('Reset email configuration missing');
        return;
      }
      const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.emailNormalized, email));
      if (!user?.passwordHash || user.status !== 'active') return;
      const { token } = await issuePasswordReset(db, user.id);
      const url = new URL('/recupero-password', appBaseUrl);
      url.searchParams.set('token', token);
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + emailProviderApiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: emailFrom,
          to: [user.email],
          subject: 'Reimposta la password di PuntaQui',
          text:
            'Scegli una nuova password entro 30 minuti. Se non hai richiesto la modifica, ignora questa email.\n\n' +
            url.href,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) console.error('Reset email failed', response.status);
    });
  redirect('/recupero-password?inviata=1');
}

export async function resetPassword(form: FormData) {
  const password = String(form.get('password') ?? '');
  const token = String(form.get('token') ?? '');
  if (password !== form.get('confirmation') || password.length < 12 || password.length > 128)
    redirect('/recupero-password?errore=password&token=' + encodeURIComponent(token.slice(0, 43)));
  const db = getDb();
  if (
    !(await allowRateLimitedAction(db, [
      {
        namespace: 'reset-confirm',
        subject: await requestIpSubject(),
        limit: 20,
        windowMs: 900000,
      },
    ])) ||
    !(await applyPasswordReset(db, token, password))
  )
    redirect('/recupero-password?errore=token');
  redirect('/recupero-password?ok=1');
}
