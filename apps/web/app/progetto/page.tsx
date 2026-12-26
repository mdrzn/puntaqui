import Link from 'next/link';
import { MarketingPage, PageHero } from '@/components/site';
export const metadata = { title: 'Il progetto' };
export default async function ProjectPage() {
  return (
    <MarketingPage>
      <PageHero
        eyebrow="Il progetto"
        title="PuntaQui"
        lead="Un progetto personale per creare QR e gestire link dinamici, disponibile gratuitamente."
      />
      <section className="band">
        <p>Codice sotto licenza AGPL-3.0.</p>
        <div className="creator-shortcuts">
          <Link href="/generatore-qr-code-gratis">Prova il generatore</Link>
          <Link href="/esempio/ristorante/pranzo">Prova la demo del ristorante</Link>
        </div>
        <h2>Come è costruito</h2>
        <p>
          Il sito comprende un editor QR con anteprima, un servizio di redirect e controlli di
          sicurezza eseguiti in background. La programmazione sceglie la destinazione in base al
          giorno e all&apos;orario; la dashboard mostra statistiche aggregate.
        </p>
        <p>
          L&apos;applicazione usa TypeScript, Next.js e PostgreSQL. La gestione include controlli
          anti-abuso e un pannello amministrativo per supervisionare il servizio.
        </p>
      </section>
    </MarketingPage>
  );
}
