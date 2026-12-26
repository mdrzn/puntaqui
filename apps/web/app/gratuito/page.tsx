import Link from 'next/link';
import { MarketingPage, PageHero } from '@/components/site';
import { FreeLimits } from '@/components/free-limits';
export const metadata = { title: 'Servizio gratuito' };
export default async function FreePage() {
  return (
    <MarketingPage>
      <PageHero
        eyebrow="Servizio gratuito"
        title="Tutte le funzioni, senza abbonamento."
        lead="PuntaQui è un progetto personale gratuito. Non ci sono piani a pagamento o funzioni da sbloccare."
      />
      <FreeLimits details />
      <section className="band">
        <h2>Cosa puoi fare gratis</h2>
        <p>
          Scarica un QR statico senza account. Con un account verificato puoi creare un QR dinamico,
          aggiungere il logo e cambiare la destinazione anche dopo la stampa.
        </p>
        <div className="actions-row">
          <Link className="btn btn-accent" href="/generatore-qr-code-gratis">
            Crea un QR statico
          </Link>
          <Link className="btn btn-ghost" href="/qr-code-dinamico-gratis">
            Crea un QR dinamico
          </Link>
        </div>
      </section>
      <section className="band">
        <h2>Uso del servizio</h2>
        <p>
          La creazione e le modifiche possono essere temporaneamente limitate per proteggere le
          risorse disponibili. Sono vietati spam, automazioni abusive e account multipli creati per
          aggirare i limiti. Il servizio non offre garanzie di disponibilità o durata illimitata.
        </p>
        <Link href="/uso-consentito">Consulta le condizioni di utilizzo</Link>
      </section>
    </MarketingPage>
  );
}
