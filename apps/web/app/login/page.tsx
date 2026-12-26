import { AccountFooter } from '@/components/site';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { loginAction } from '@/app/actions';
import { getSession } from '@/lib/auth';
import { BrandLogo } from '@/components/brand';

export const metadata = { title: 'Accedi' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ errore?: string; riprendi?: string; modello?: string }>;
}) {
  if ((await getSession()) !== null) {
    redirect('/dashboard');
  }
  const { errore, riprendi, modello } = await searchParams;

  return (
    <>
      <main className="narrow">
        <Link href="/" className="wordmark">
          <BrandLogo />
        </Link>
        <h1>Accedi a PuntaQui</h1>
        {riprendi === '1' && (
          <p className="hint">
            Accedi per creare un nuovo Smart QR con URL PuntaQui. Il QR statico già scaricato non
            cambia.
          </p>
        )}
        {errore !== undefined && (
          <p className="notice">
            {errore === 'limite'
              ? 'Troppi tentativi. Attendi qualche minuto e riprova.'
              : 'Email o password non corretti.'}
          </p>
        )}
        <form action={loginAction}>
          <input type="hidden" name="model" value={modello ?? ''} />
          <input type="hidden" name="resumeDraft" value={riprendi === '1' ? '1' : '0'} />
          <label className="field">
            <span>Email</span>
            <input type="email" name="email" autoComplete="username" required />
          </label>
          <label className="field">
            <span>Password</span>
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
          <button type="submit" className="btn btn-accent">
            Accedi
          </button>
          <p className="hint">
            Non hai ancora un account?{' '}
            <Link
              href={
                riprendi === '1'
                  ? '/registrazione?draft=1'
                  : modello === 'ristorante' || modello === 'evento'
                    ? '/registrazione?modello=' + modello
                    : '/registrazione'
              }
            >
              Crealo ora
            </Link>
            .
          </p>
        </form>
        <p>
          <Link href="/recupero-password">Password dimenticata?</Link>
        </p>
      </main>
      <AccountFooter />
    </>
  );
}
