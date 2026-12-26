import Link from 'next/link';
import { MarketingPage, PageHero } from '@/components/site';
import { entitlementsFor } from '@puntaqui/billing';
export const metadata = { title: 'Servizio gratuito' };
export default async function FreePage() {
  const limits = entitlementsFor('gratis');
  return (
    <MarketingPage>
      <PageHero
        eyebrow="Servizio gratuito"
        title="Tutte le funzioni, senza abbonamento."
        lead="PuntaQui è un progetto personale gratuito. Non ci sono piani a pagamento o funzioni da sbloccare."
      />
      <section className="band">
        <h2>QR statici e Smart Link</h2>
        <p>
          Puoi scaricare un QR statico senza account. Con un account verificato puoi creare link
          pqui.it con destinazioni modificabili, programmazione, statistiche e QR personalizzati con
          logo. Il QR dinamico è un nuovo codice: non sostituisce quello statico già stampato.
        </p>
        <h2>Limiti di utilizzo</h2>
        <p>
          Ogni account può gestire {limits.maxManagedLinks} link non archiviati e{' '}
          {limits.maxDestinationsPerLink} destinazioni per link. Le statistiche sono consultabili
          per {limits.analyticsMaxDays} giorni. Le scansioni non hanno una quota mensile
          commerciale; restano applicabili i controlli anti-abuso.
        </p>
        <p>
          La creazione e le modifiche possono essere temporaneamente limitate per proteggere le
          risorse disponibili. Sono vietati spam, automazioni abusive e account multipli creati per
          aggirare i limiti. Il servizio non offre garanzie di disponibilità o durata illimitata.
        </p>
        <Link href="/uso-consentito">Consulta le condizioni di utilizzo</Link>
      </section>
      <Link className="btn btn-accent" href="/generatore-qr-code-gratis">
        Crea un QR statico
      </Link>{' '}
      <Link className="btn btn-ghost" href="/qr-code-dinamico-gratis">
        Crea un QR dinamico
      </Link>
    </MarketingPage>
  );
}
