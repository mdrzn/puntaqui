import { CtaBand, MarketingPage, PageHero } from '@/components/site';

export const metadata = { title: 'Analytics' };

export default async function AnalyticsPage() {
  return (
    <MarketingPage>
      <PageHero
        title="Quante volte hanno aperto il tuo QR?"
        lead="Con un QR dinamico vedi quante aperture arrivano dal codice stampato e quante dal link breve. Scegli un periodo di 7, 30 o 90 giorni ed esporta i risultati in CSV."
        action={['/qr-code-dinamico-gratis', 'Crea un QR con statistiche']}
      />

      <section className="band">
        <h2>Volantini o locandine?</h2>
        <p>
          Crea due QR dinamici con la stessa destinazione e un nome diverso. Stampa un codice per
          materiale. Ecco un esempio con dati simulati su 7 giorni.
        </p>
        <div className="compare">
          <div>
            <h3>Volantini</h3>
            <p>84 scansioni</p>
            <progress value={84} max={120} aria-label="Volantini, 84 scansioni" />
          </div>
          <div>
            <h3>Locandine</h3>
            <p>36 scansioni</p>
            <progress value={36} max={120} aria-label="Locandine, 36 scansioni" />
          </div>
        </div>
        <p>
          Il QR dei volantini ha generato il 70% delle scansioni. Per confrontare la resa considera
          anche quante copie hai distribuito e quanto sono costate.
        </p>
      </section>
      <section className="band">
        <h2>Come leggere i dati</h2>
        <p>
          I QR dinamici esportati includono il parametro <code>?src=qr</code>. Anche chi condivide
          quel link completo genera aperture attribuite al QR.
        </p>
        <p>
          I redirect usano un identificatore che cambia ogni giorno per stimare le visite uniche. Le
          statistiche escludono i bot riconosciuti e conservano gli eventi per 90 giorni. I QR
          statici aprono il contenuto direttamente e non producono statistiche.
        </p>
      </section>
      <CtaBand
        title="Misura le aperture della prossima campagna."
        action={['/qr-code-dinamico-gratis', 'Crea un QR con statistiche']}
      />
    </MarketingPage>
  );
}
