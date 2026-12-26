import Link from 'next/link';
import { MarketingPage, PageHero } from '@/components/site';
import { ExampleStats } from '@/components/example-stats';
import { getSession } from '@/lib/auth';
import styles from './stats.module.css';

export const metadata = {
  title: 'Statistiche dei QR dinamici',
  description:
    'Prova il grafico delle aperture da QR e link breve. Confronta 7, 30 o 90 giorni e scarica un CSV di esempio.',
};

export default async function AnalyticsPage() {
  const session = await getSession();
  return (
    <MarketingPage active="/analytics">
      <div className={styles.overview}>
        <PageHero
          title="Le statistiche dei QR"
          lead="Quante volte viene aperto il menu dal QR sul tavolo? E dal link che hai condiviso? Prova a cambiare periodo nel grafico."
          action={
            session
              ? ['/dashboard', 'Scegli uno dei tuoi QR']
              : ['/qr-code-dinamico-gratis', 'Crea un QR con statistiche']
          }
        />
        <ExampleStats expanded />
      </div>
      <section className="band">
        <h2>Come leggere le aperture</h2>
        <div className="steps">
          <div>
            <h3>Dal QR o dal link?</h3>
            <p>
              Il QR dinamico include <code>?src=qr</code>. Chi condivide l’indirizzo completo
              mantiene questa indicazione. Le aperture dell’indirizzo breve senza parametro contano
              come dirette.
            </p>
          </div>
          <div>
            <h3>Visite ripetute</h3>
            <p>
              Ogni apertura valida conta. PuntaQui esclude i bot riconosciuti e stima le visite
              uniche con un identificatore che cambia ogni giorno.
            </p>
          </div>
          <div>
            <h3>Storico di 90 giorni</h3>
            <p>
              Apri il QR in <Link href="/dashboard">I miei link</Link> e scegli Statistiche. Puoi
              esportare i dati in CSV. I QR statici si aprono direttamente e non registrano visite.
            </p>
          </div>
        </div>
      </section>
    </MarketingPage>
  );
}
