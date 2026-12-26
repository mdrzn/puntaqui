import { FormActivity } from '@/components/action-feedback';
import { PasswordField } from '@/components/password-field';
import { AccountPage } from '@/components/account-page';
import Link from 'next/link';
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
    <AccountPage>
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
        <p>Se esiste un account attivo per questa email riceverai un link valido per 30 minuti.</p>
      ) : token ? (
        <form action={resetPassword}>
          <FormActivity />
          <input type="hidden" name="token" value={token} />
          <PasswordField name="password" label="Nuova password" hint="Almeno 12 caratteri." />
          <PasswordField name="confirmation" label="Ripeti la password" />
          <button className="btn btn-accent">Salva password</button>
        </form>
      ) : (
        <form action={requestReset}>
          <FormActivity label="Invio email…" />
          <label className="field">
            Email
            <input type="email" name="email" autoComplete="email" required maxLength={200} />
          </label>
          <button className="btn btn-accent">Invia link di recupero</button>
        </form>
      )}
      <p>
        <Link href="/login">Torna all’accesso</Link>
      </p>
    </AccountPage>
  );
}
