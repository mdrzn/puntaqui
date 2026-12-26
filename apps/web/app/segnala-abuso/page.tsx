import { FormActivity } from '@/components/action-feedback';
import { reportAbuseAction } from '@/app/actions';
import { MarketingPage, PageHero } from '@/components/site';

export const metadata = { title: 'Segnala un abuso' };

export default async function AbuseReportPage({
  searchParams,
}: {
  searchParams: Promise<{ link?: string; ok?: string; errore?: string }>;
}) {
  const { ok, errore, link } = await searchParams;

  return (
    <MarketingPage>
      <PageHero
        eyebrow="Sicurezza"
        title={
          <>
            Segnala un link <em>sospetto.</em>
          </>
        }
        lead="Hai inquadrato un QR o cliccato un link puntaqui.com o pqui.it che porta a phishing, truffe o contenuti pericolosi? Diccelo: le segnalazioni fondate vengono gestite con priorità."
      />

      {ok !== undefined && (
        <p className="notice" style={{ borderLeftColor: 'var(--safe)' }}>
          Segnalazione ricevuta, grazie. La esamineremo al più presto; se hai lasciato
          un&rsquo;email ti aggiorneremo sull&rsquo;esito.
        </p>
      )}
      {errore !== undefined && (
        <p className="notice">
          {errore === 'limite'
            ? 'Hai inviato troppe segnalazioni. Riprova più tardi.'
            : 'Indica almeno il link segnalato e il motivo.'}
        </p>
      )}

      {ok === undefined && (
        <form
          action={reportAbuseAction}
          style={{ display: 'grid', gap: '1.1rem', maxWidth: '32rem', marginBottom: '2rem' }}
        >
          <FormActivity label="Invio…" />
          <label className="field">
            <span>Link segnalato</span>
            <input
              type="text"
              name="url"
              defaultValue={
                typeof link === 'string' && /^(pqui\.it|puntaqui\.com)\/[a-z0-9-]{1,64}$/.test(link)
                  ? link
                  : ''
              }
              placeholder="pqui.it/esempio"
              required
              maxLength={500}
            />
          </label>
          <label className="field">
            <span>Motivo</span>
            <select name="reason" required defaultValue="">
              <option value="" disabled>
                Scegli un motivo
              </option>
              <option value="phishing">Phishing o furto di credenziali</option>
              <option value="malware">Malware o download ingannevole</option>
              <option value="impersonation">Impersonificazione di un marchio o servizio</option>
              <option value="scam">Truffa o frode</option>
              <option value="illegal">Contenuti illegali</option>
              <option value="spam">Spam</option>
              <option value="other">Altro</option>
            </select>
          </label>
          <label className="field">
            <span>Dettagli (facoltativo)</span>
            <input
              type="text"
              name="details"
              placeholder="Cosa hai visto dopo la scansione?"
              maxLength={2000}
            />
          </label>
          <label className="field">
            <span>La tua email (facoltativa, per aggiornarti)</span>
            <input type="email" name="email" maxLength={200} />
          </label>
          <div style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true">
            <label>
              Sito web
              <input type="text" name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <div className="actions-row">
            <button type="submit" className="btn btn-accent">
              Invia la segnalazione
            </button>
          </div>
        </form>
      )}
    </MarketingPage>
  );
}
