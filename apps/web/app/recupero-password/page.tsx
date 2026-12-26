import { AccountFooter } from '@/components/site';
import Link from 'next/link';
import { BrandLogo } from '@/components/brand';
import { requestReset, resetPassword } from './actions';
export const metadata = {
  title: 'Recupera password',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};
export default async function Recovery({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; inviata?: string; ok?: string; errore?: string }>;
}) {
  const { token, inviata, ok, errore } = await searchParams;
  return (
    <>
      <main className="narrow">
        <Link href="/" className="wordmark">
          <BrandLogo />
        </Link>
        <h1>{token ? 'Scegli una nuova password' : 'Recupera password'}</h1>
        {errore && (
          <p role="alert">
            {errore === 'password'
              ? 'Inserisci due password uguali di almeno 12 caratteri.'
              : 'Link non valido o scaduto. Richiedine uno nuovo.'}
          </p>
        )}
        {ok ? (
          <p>Password aggiornata. Accedi con la nuova password.</p>
        ) : inviata ? (
          <p>
            Se esiste un account attivo per questa email riceverai un link valido per 30 minuti.
          </p>
        ) : token ? (
          <form action={resetPassword}>
            <input type="hidden" name="token" value={token} />
            <label className="field">
              Nuova password (almeno 12 caratteri)
              <input
                name="password"
                autoComplete="new-password"
                type="password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
            <label className="field">
              Ripeti la password
              <input
                name="confirmation"
                autoComplete="new-password"
                type="password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
            <button className="btn">Salva password</button>
          </form>
        ) : (
          <form action={requestReset}>
            <label className="field">
              Email
              <input type="email" name="email" autoComplete="email" required maxLength={200} />
            </label>
            <button className="btn">Invia link di recupero</button>
          </form>
        )}
        <p>
          <Link href="/login">Accedi</Link>
        </p>
      </main>
      <AccountFooter />
    </>
  );
}
