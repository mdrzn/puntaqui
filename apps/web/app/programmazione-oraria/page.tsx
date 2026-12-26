import { DEFAULT_QR_DESIGN, renderQrSvg } from '@puntaqui/qr';
import { CtaBand, MarketingPage, PageHero } from '@/components/site';
import { LiveDemo } from '@/components/live-demo';

export const metadata = { title: 'Programmazione oraria' };

export default async function SchedulingPage() {
  const qrSvg = renderQrSvg('https://pqui.it/aperitivo?src=qr', {
    ...DEFAULT_QR_DESIGN,
    foreground: '#1b1813',
    background: '#fffdf7',
  });

  return (
    <MarketingPage>
      <PageHero
        title="Un QR, un menu per ogni orario."
        lead="Alle 12:30 il QR del tavolo apre il pranzo. Alle 20:30 apre la cena. Prova a cambiare orario nella demo."
        action={['/esempio/ristorante/pranzo', 'Prova il QR del ristorante']}
      />

      <LiveDemo qrSvg={qrSvg} />

      <section className="band">
        <h2>Come scegliere le regole</h2>
        <div className="steps">
          <div>
            <h3>Fasce settimanali</h3>
            <p>
              Colazione, pranzo, aperitivo, cena: ogni fascia con i suoi giorni e i suoi orari,
              incluse le fasce a cavallo della mezzanotte per chi chiude alle due.
            </p>
          </div>
          <div>
            <h3>Periodi speciali</h3>
            <p>
              La sagra, i saldi, la chiusura estiva: un periodo con date precise vince sulla
              programmazione settimanale, poi tutto torna come prima da solo.
            </p>
          </div>
          <div>
            <h3>Modifica manuale</h3>
            <p>
              Serata imprevista? Forza una destinazione per un&rsquo;ora, per una serata o finché
              non decidi tu. La programmazione resta intatta sotto.
            </p>
          </div>
        </div>
      </section>

      <section className="band">
        <h2>Sai sempre cosa è attivo e cosa succede dopo.</h2>
        <p className="lead">
          La dashboard mostra la destinazione attiva in questo momento, il motivo per cui è attiva e
          i prossimi tre cambi in calendario. Puoi simulare una data e un orario nel fuso del link
          prima della stampa.
        </p>
      </section>

      <section className="band">
        <h2>E fuori dalle fasce?</h2>
        <p className="lead">
          Vale sempre la destinazione predefinita: la pagina prenotazioni, il tuo sito, un modulo di
          contatto. Assicurati che anche questa pagina sia attiva e verificata.
        </p>
      </section>

      <CtaBand
        title="Imposta i tuoi orari."
        action={['/links/new?modello=ristorante', 'Usa il modello Ristorante']}
      />
    </MarketingPage>
  );
}
