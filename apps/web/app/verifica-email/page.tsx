import { FormActivity } from '@/components/action-feedback';
import { AccountPage } from '@/components/account-page';
import Link from 'next/link';
import { confirmEmailAction, resendVerificationEmailAction } from '@/app/actions';
import { getSession } from '@/lib/auth';

export const metadata = {
  title: 'Verifica email',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};
export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  configurazione: 'L’invio email non è ancora configurato. Riprova più tardi.',
  invio: 'Non è stato possibile inviare l’email. Riprova tra qualche minuto.',
  limite: 'Hai richiesto troppi invii. Riprova tra un’ora.',
  scaduto: 'Il link è scaduto. Richiedine uno nuovo.',
  token: 'Il link non è valido oppure è stato sostituito da un invio più recente.',
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{
    modello?: string;
    token?: string | string[];
    inviata?: string | string[];
    stato?: string | string[];
    draft?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';
  const status = typeof params.stato === 'string' ? params.stato : '';
  const resumeDraft = params.draft === '1';
  const session = await getSession();

  return (
    <AccountPage>
      <section className="auth-card">
        <h1>Conferma il tuo indirizzo.</h1>
        {token !== '' ? (
          <>
            <p>La conferma abilita la pubblicazione del tuo Smart Link.</p>
            <form action={confirmEmailAction}>
              <FormActivity label="Verifica…" />
              <input type="hidden" name="model" value={params.modello ?? ''} />
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="resumeDraft" value={resumeDraft ? '1' : '0'} />
              <button type="submit" className="btn btn-accent">
                Verifica indirizzo email
              </button>
            </form>
          </>
        ) : (
          <>
            <p>
              {params.inviata === '1'
                ? 'Ti abbiamo inviato un link valido per 24 ore.'
                : 'Devi verificare l’indirizzo prima di pubblicare uno Smart Link.'}
            </p>
            {status === 'verificata' ? (
              <p className="notice" style={{ borderLeftColor: 'var(--safe)' }}>
                Questo indirizzo email è già stato verificato. Puoi accedere e continuare.
              </p>
            ) : status !== '' ? (
              <p className="notice notice-error" role="alert">
                {ERRORS[status] ?? ERRORS.invio}
              </p>
            ) : null}
            {session !== null && status !== 'verificata' && (
              <>
                {resumeDraft && (
                  <p>
                    Se apri l’email in un’altra scheda, dopo la verifica torna qui e{' '}
                    <Link href="/links/new?riprendi=1">riprendi il tuo QR</Link>.
                  </p>
                )}
                <form action={resendVerificationEmailAction}>
                  <FormActivity label="Invio email…" />
                  <input type="hidden" name="model" value={params.modello ?? ''} />
                  <input type="hidden" name="resumeDraft" value={resumeDraft ? '1' : '0'} />
                  <button type="submit" className="btn btn-ghost">
                    Invia di nuovo
                  </button>
                </form>
              </>
            )}
            {session === null && status !== 'verificata' && (
              <Link href="/login" className="btn btn-ghost">
                Accedi a PuntaQui
              </Link>
            )}
            {status === 'verificata' && (
              <Link href={session === null ? '/login' : '/dashboard'} className="btn btn-accent">
                {session === null ? 'Accedi' : 'Continua'}
              </Link>
            )}
          </>
        )}
      </section>
    </AccountPage>
  );
}
