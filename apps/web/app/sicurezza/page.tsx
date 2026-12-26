import Link from 'next/link';
import { CtaBand, MarketingPage, PageHero } from '@/components/site';

export const metadata = { title: 'Sicurezza' };

export default async function SecurityPage() {
  return (
    <MarketingPage>
      <PageHero
        title="Controlla dove porta un link."
        lead="Puoi verificare il dominio di destinazione prima di aprirlo. Prova con il QR del ristorante, oppure segnala un link sospetto."
        action={['/verifica/pqui.it/aperitivo', 'Verifica il link della demo']}
      />

      <section className="band">
        <h2>Come proteggiamo ogni destinazione</h2>
        <div className="steps">
          <div>
            <h3>Controlli alla pubblicazione</h3>
            <p>
              Solo indirizzi http(s) pubblici e ben formati: niente credenziali nascoste, niente
              reti private, niente schemi strani. Le destinazioni sospette non vanno online.
            </p>
          </div>
          <div>
            <h3>Blocchi immediati</h3>
            <p>
              Un link confermato pericoloso smette di reindirizzare e mostra una pagina neutra. Le
              destinazioni attive vengono ricontrollate circa ogni settimana, o prima se richiesto
              da una segnalazione o dalla scadenza del risultato. I link archiviati e le
              destinazioni disabilitate non generano ricontrolli periodici.
            </p>
          </div>
          <div>
            <h3>Nomi protetti</h3>
            <p>
              Gli slug che imitano banche, poste, marchi e servizi pubblici sono riservati: nessuno
              può creare pqui.it/nome-della-tua-banca.
            </p>
          </div>
        </div>
      </section>

      <section className="band">
        <h2>Trasparenza per chi inquadra</h2>
        <p className="lead">
          Ogni Smart Link ha una pagina di verifica pubblica che mostra dove porta in questo
          momento, senza aprire la destinazione. E se qualcosa non torna, la segnalazione è a un
          click: <Link href="/segnala-abuso">segnala un abuso</Link>.
        </p>
      </section>

      <section className="band">
        <h2>Domini separati, rischi separati.</h2>
        <p className="lead">
          I link dinamici usano pqui.it, separato dal sito puntaqui.it. I link già creati su
          puntaqui.com restano compatibili. Questa separazione distingue il sito principale dal
          servizio di redirect.
        </p>
      </section>

      <CtaBand
        title="Hai trovato un link sospetto?"
        action={['/segnala-abuso', 'Segnala un abuso']}
      />
    </MarketingPage>
  );
}
