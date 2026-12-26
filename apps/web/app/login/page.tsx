import { FormActivity } from '@/components/action-feedback';
import { Icon } from '@/components/icons';
import { PasswordField } from '@/components/password-field';
import { AccountPage } from '@/components/account-page';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { loginAction } from '@/app/actions';
import { getSession } from '@/lib/auth';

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
    <AccountPage>
      <h1>Accedi a PuntaQui</h1>
      {riprendi === '1' && (
        <p className="hint">
          Accedi per creare un nuovo Smart QR con URL PuntaQui. Il QR statico già scaricato non
          cambia.
        </p>
      )}
      {errore !== undefined && (
        <p className="notice" role="alert">
          {errore === 'limite'
            ? 'Troppi tentativi. Attendi qualche minuto e riprova.'
            : 'Email o password non corretti.'}
        </p>
      )}
      <form action={loginAction}>
        <FormActivity label="Accesso…" />
        <input type="hidden" name="model" value={modello ?? ''} />
        <input type="hidden" name="resumeDraft" value={riprendi === '1' ? '1' : '0'} />
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            placeholder="nome@esempio.it"
            name="email"
            autoComplete="username"
            required
          />
        </label>
        <PasswordField name="password" label="Password" current />
        <Link className="forgot-link" href="/recupero-password">
          Password dimenticata?
        </Link>
        <button type="submit" className="btn btn-accent">
          Accedi <Icon name="arrow" size={19} />
        </button>
        <p className="join-line">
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
        </p>
      </form>
    </AccountPage>
  );
}
