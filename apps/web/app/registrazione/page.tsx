import Link from 'next/link';
import { redirect } from 'next/navigation';
import { registerAccountAction } from '@/app/actions';
import { Icon } from '@/components/icons';
import { MarketingPage, PageHero } from '@/components/site';
import { getSession } from '@/lib/auth';

export const metadata = { title: 'Crea account' };

const ERROR_MESSAGES: Record<string, string> = {
  email: 'Controlla l’indirizzo email e riprova.',
  password: 'Usa almeno 12 caratteri e ripeti la stessa password.',
  account: 'Non è stato possibile creare l’account. Se l’email è già registrata, accedi.',
  limite: 'Sono state effettuate troppe registrazioni. Riprova più tardi.',
};

export default async function RegistrationPage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string; modello?: string; errore?: string }>;
}) {
  if ((await getSession()) !== null) redirect('/links/new');
  const { draft, errore, modello } = await searchParams;
  const savesDraft = draft === '1';

  return (
    <MarketingPage>
      <PageHero
        eyebrow="Crea il tuo account"
        title={
          savesDraft ? (
            <>Salva il tuo QR dinamico.</>
          ) : (
            <>
              Crea il tuo account gratuito
              {modello === 'ristorante'
                ? ' per il ristorante'
                : modello === 'evento'
                  ? ' per l’evento'
                  : ''}
              .
            </>
          )
        }
        lead={
          savesDraft
            ? 'PuntaQui riusa destinazione e aspetto per generare un nuovo QR con URL breve. Il QR statico già scaricato resta statico e non cambia.'
            : 'Crea e gestisci QR dinamici gratuitamente, con programmazione e statistiche.'
        }
      />

      <section className="access-layout">
        <div className="access-form-card">
          {errore !== undefined && (
            <p className="notice">
              {ERROR_MESSAGES[errore] ?? 'Non è stato possibile creare l’account.'}
            </p>
          )}

          <form action={registerAccountAction}>
            <input type="hidden" name="model" value={modello ?? ''} />
            <label className="field">
              <span>Nome</span>
              <input type="text" name="name" maxLength={120} autoComplete="name" />
            </label>
            <label className="field">
              <span>Email</span>
              <input type="email" name="email" required maxLength={200} autoComplete="email" />
              <small>Va bene anche un indirizzo email personale.</small>
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                name="password"
                required
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
              />
              <small>Almeno 12 caratteri.</small>
            </label>
            <label className="field">
              <span>Ripeti la password</span>
              <input
                type="password"
                name="passwordConfirmation"
                required
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
              />
            </label>
            <label className="field">
              <span>Attività (facoltativo)</span>
              <input
                type="text"
                name="businessName"
                placeholder="Trattoria da Mario, Bologna"
                maxLength={200}
                autoComplete="organization"
              />
            </label>
            <input type="hidden" name="resumeDraft" value={savesDraft ? '1' : '0'} />
            <div style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true">
              <label>
                Sito web
                <input type="text" name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            <button type="submit" className="btn btn-accent">
              {savesDraft ? 'Crea account e QR dinamico' : 'Crea account'}{' '}
              <Icon name="arrow" size={17} />
            </button>
            <p className="hint">
              Creando l&rsquo;account accetti i <Link href="/termini">termini di servizio</Link> e
              confermi di aver letto la <Link href="/privacy">privacy</Link>.
            </p>
          </form>

          <p className="access-login">
            Hai già un account?{' '}
            <Link
              href={
                savesDraft
                  ? '/login?riprendi=1'
                  : modello === 'ristorante' || modello === 'evento'
                    ? '/login?modello=' + modello
                    : '/login'
              }
            >
              Accedi
            </Link>
            .
          </p>
        </div>

        <aside className="access-side-card">
          <h2>{savesDraft ? 'Ricevi un nuovo QR dinamico.' : 'Tutte le funzioni sono incluse.'}</h2>
          <ol>
            <li>
              <span>1</span>
              <div>
                <strong>Account e spazio personale</strong>
                <p>Una dashboard per gestire i tuoi QR.</p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>QR dinamici gratuiti</strong>
                <p>Nuovo QR, URL breve su pqui.it e statistiche a 90 giorni.</p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Controlli prima della pubblicazione</strong>
                <p>Email e destinazione devono essere verificate.</p>
              </div>
            </li>
          </ol>
          <div className="access-assurance">
            <Icon name="shield" />
            <p>
              <strong>Servizio gratuito, senza abbonamenti.</strong>
            </p>
          </div>
        </aside>
      </section>
    </MarketingPage>
  );
}
