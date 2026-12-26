import Image from 'next/image';
import Link from 'next/link';
import type { Metadata } from 'next';
import { DEFAULT_QR_DESIGN, renderQrSvg } from '@puntaqui/qr';
import { BrandLogoDirectional } from '@/components/brand';
import { MenuDemo } from '@/components/menu-demo';
import { ToolLinks } from '@/components/tool-links';
import styles from './home.module.css';
import { Icon } from '@/components/icons';
import { getSession } from '@/lib/auth';
import layout from '@/components/marketing-layout.module.css';

export const metadata: Metadata = {
  title: 'Homepage ibrida',
  description:
    'Una proposta ibrida per PuntaQui: QR dinamici, programmazione, statistiche gratuite.',
  robots: { index: false, follow: true },
};

const COMPARISON = [
  ['Costo', 'Gratis', 'Gratis'],
  ['Account', 'Facoltativo', 'Richiesto'],
  ['Destinazione', 'Fissa', 'Modificabile'],
  ['Orari e date', '–', 'Inclusi'],
  ['Statistiche', '–', '90 giorni'],
  ['Download', 'PNG e SVG', 'PNG e SVG'],
];
const MOMENTS = [
  { time: '1–13 giugno', title: 'Biglietti', note: 'Prenota un posto', tone: 'amber' },
  { time: '14 giugno', title: 'Programma', note: 'Consulta gli orari', tone: 'green' },
  { time: 'Dal 15 giugno', title: 'Materiali', note: 'Scarica le slide', tone: 'coral' },
];
const FAQS = [
  [
    'Posso rendere dinamico un QR statico già stampato?',
    'Il QR statico conserva l’indirizzo originale. Per cambiare la destinazione con PuntaQui devi creare e stampare un nuovo QR dinamico.',
  ],
  [
    'Posso cambiare la destinazione dopo la stampa?',
    'Sì. Il QR contiene il tuo URL breve, mentre la destinazione viene scelta a ogni scansione. Puoi aggiornarla senza ristampare.',
  ],
  [
    'C’è un limite alle scansioni?',
    'Non ci sono quote di scansioni per link. Si applicano limiti di utilizzo e protezioni anti-abuso per mantenere disponibile il servizio.',
  ],
  [
    'Che statistiche ottengo?',
    'Scansioni totali e giornaliere, visite uniche stimate, sorgenti, destinazioni servite e famiglie di dispositivi, con dati minimizzati.',
  ],
  [
    'Il servizio è gratuito?',
    'Sì. Tutte le funzioni sono gratuite per ogni account, con gli stessi limiti di utilizzo. Non ci sono abbonamenti.',
  ],
  [
    'Posso provare subito?',
    'Sì. Crea e scarica un QR statico senza account. Registrati e verifica la tua email per pubblicare un nuovo QR dinamico.',
  ],
] as const;

export default async function HybridHomePage() {
  const session = await getSession();
  const qrSvg = renderQrSvg('https://pqui.it/aperitivo?src=qr', {
    ...DEFAULT_QR_DESIGN,
    foreground: '#062d27',
    background: '#fffdf8',
    moduleShape: 'rounded',
    finderShape: 'rounded',
  });

  return (
    <div className={`v2-page v3-page ${styles.home} ${layout.home}`}>
      <header className="v2-header">
        <div className="v2-shell v2-nav">
          <Link href="/" className="v2-logo-link">
            <BrandLogoDirectional />
          </Link>
          <nav className="v2-main-nav" aria-label="Navigazione principale">
            <a href="#prodotto">Statico o dinamico</a>
            <a href="#casi">Casi d&rsquo;uso</a>
            <a href="#come-funziona">Come funziona</a>
            <a href="#gratuito">Servizio gratuito</a>
          </nav>
          <nav className="v2-account-nav" aria-label="Account">
            {session ? (
              <Link href="/dashboard" className="v2-button v2-button-primary">
                I miei link <Icon name="arrow" size={16} />
              </Link>
            ) : (
              <>
                <Link href="/login">Accedi</Link>
                <Link
                  href={session ? '/links/new' : '/registrazione'}
                  className="v2-button v2-button-primary"
                >
                  {session ? 'Crea un QR' : 'Registrati gratis'} <Icon name="arrow" size={16} />
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        <section className="v2-hero v2-shell">
          <div className="v2-hero-copy">
            <h1>
              Stampa il QR.
              <br />
              <em>Cambia il link.</em>
            </h1>
            <p>
              Con PuntaQui puoi cambiare la pagina che si apre dopo la scansione, anche in base al
              giorno e all’orario. Il QR stampato resta lo stesso.
            </p>
            <div className="v2-actions">
              <Link
                className="v2-button v2-button-primary"
                href={session ? '/links/new' : '/qr-code-dinamico-gratis'}
              >
                Crea un QR dinamico <Icon name="arrow" size={18} />
              </Link>
              <Link
                className="v2-button v2-button-secondary"
                href={session ? '/generatore-qr-code-gratis' : '/links/new'}
              >
                Crea un QR statico
              </Link>
            </div>
            <small>Tutto gratis. Per i QR statici puoi iniziare senza account.</small>
          </div>
          <div className="v2-hero-visual" aria-label="Un QR collegato a diversi momenti">
            <span className="v2-orbit" aria-hidden="true" />
            <span className="v2-shape v2-shape-coral" aria-hidden="true" />
            <span className="v2-shape v2-shape-amber" aria-hidden="true" />
            <MenuDemo svg={qrSvg} />
          </div>
        </section>

        <section className="v2-proof v2-shell" aria-label="Vantaggi principali">
          <div>
            <span className="v2-proof-icon">
              <Icon name="link" />
            </span>
            <strong>Fino a 250 link per account</strong>
          </div>
          <div>
            <span className="v2-proof-icon v2-proof-coral">
              <Icon name="pen" />
            </span>
            <strong>20 destinazioni per link</strong>
          </div>
          <div>
            <span className="v2-proof-icon v2-proof-plum">
              <Icon name="chart" />
            </span>
            <strong>Statistiche di 90 giorni</strong>
          </div>
        </section>

        <section className="v2-photo-strip v2-shell" id="casi">
          <div className="v2-photo-frame">
            <Image
              src="/index2/puntaqui-use-cases-v1.webp"
              alt="QR stampati in un ristorante, su un prodotto e all’ingresso di un evento"
              fill
              sizes="(max-width: 800px) 1600px, 1200px"
              priority
            />
            <div className="v2-photo-labels">
              <Link href="/qr-code-menu-ristorante">
                <Icon name="restaurant" /> Ristoranti e caffè <Icon name="arrow" />
              </Link>
              <Link href="/qr-code-con-logo">
                <Icon name="package" /> Prodotti e packaging <Icon name="arrow" />
              </Link>
              <Link href="#come-funziona">
                <Icon name="event" /> Eventi e strutture <Icon name="arrow" />
              </Link>
            </div>
          </div>
        </section>

        <section className="v3-comparison v2-shell" id="prodotto">
          <div className="v3-comparison-copy">
            <h2>Quale QR ti serve?</h2>
            <p>
              Un QR statico contiene il dato che inserisci, per esempio la password del Wi-Fi. Un QR
              dinamico contiene un link breve di cui puoi cambiare la destinazione.
            </p>
          </div>
          <div className="v3-table-wrap">
            <table className="v3-table">
              <caption>Confronto tra QR statico e dinamico</caption>
              <thead>
                <tr>
                  <th>Funzione</th>
                  <th>Statico</th>
                  <th>Dinamico</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map(([label, fixed, dynamic]) => (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>{fixed}</td>
                    <td>{dynamic}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="v3-schedule-section v2-shell" id="come-funziona">
          <div className="v3-centered-heading">
            <h2>
              Un QR per <em>tutto l’evento.</em>
            </h2>
            <p>
              Sulla locandina stampi un solo codice. Scegli in anticipo cosa aprirà prima, durante e
              dopo l’evento.
            </p>
          </div>
          <div className="v2-schedule-panel v3-schedule-panel">
            <div className="v2-schedule-track" aria-hidden="true" />
            <div className="v2-schedule-head">
              <span>1 giugno</span>
              <span>14 giugno</span>
              <span>15 giugno</span>
              <span>30 giugno</span>
            </div>
            <div className="v2-moments">
              {MOMENTS.map((moment) => (
                <article className={`v2-moment v2-moment-${moment.tone}`} key={moment.title}>
                  <span className="v2-moment-dot" />
                  <div>
                    <strong>{moment.title}</strong>
                    <small>{moment.time}</small>
                    <p>{moment.note}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
          <div className="more">
            <Link href="/programmazione-oraria" className="v2-text-link">
              Come programmare un QR →
            </Link>{' '}
            · <Link href="/links/new?modello=evento">Usa il modello Evento</Link>
          </div>
        </section>
        <section className="v2-story v2-shell v3-analytics-story">
          <div className="v2-story-copy">
            <h2>Quante volte aprono il tuo link?</h2>
            <p>
              Confronta le scansioni del QR con le aperture del link diretto. Scopri quali
              destinazioni ricevono più visite.
            </p>
            <ul className="v2-positive-list">
              <li>
                <span>✓</span> Scansioni totali e andamento giornaliero
              </li>
              <li>
                <span>✓</span> QR, link diretto e famiglie di dispositivi
              </li>
              <li>
                <span>✓</span> Destinazioni e campagne più utilizzate
              </li>
            </ul>
            <Link href="/analytics" className="v2-text-link">
              Scopri le statistiche <Icon name="arrow" size={16} />
            </Link>
          </div>
          <div className="v2-analytics-panel">
            <div className="v2-analytics-head">
              <div>
                <small>Scansioni · ultimi 30 giorni</small>
                <strong>7.540</strong>
              </div>
              <span>Dati di esempio</span>
            </div>
            <svg
              className="v2-line-chart"
              viewBox="0 0 680 210"
              role="img"
              aria-label="Esempio di andamento delle scansioni"
            >
              <defs>
                <linearGradient id="v3-chart-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#e52b26" stopOpacity=".23" />
                  <stop offset="1" stopColor="#e52b26" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path className="v2-chart-grid" d="M20 40H660M20 90H660M20 140H660M20 190H660" />
              <path
                className="v2-chart-area v3-chart-area"
                d="M20 174 70 158 115 164 165 121 210 146 255 117 305 132 350 75 400 112 450 95 500 105 550 49 600 80 660 36V190H20Z"
              />
              <path
                className="v2-chart-line"
                d="M20 174 70 158 115 164 165 121 210 146 255 117 305 132 350 75 400 112 450 95 500 105 550 49 600 80 660 36"
              />
            </svg>
            <div className="v2-analytics-grid">
              <div>
                <small>Oggi</small>
                <strong>284</strong>
                <span>+18% rispetto a ieri</span>
              </div>
              <div>
                <small>Sorgenti</small>
                <p>
                  <b style={{ width: '72%' }} /> QR <strong>72%</strong>
                </p>
                <p>
                  <b style={{ width: '28%' }} /> Link <strong>28%</strong>
                </p>
              </div>
              <div>
                <small>Dispositivi</small>
                <p>
                  <b style={{ width: '64%' }} /> Mobile <strong>64%</strong>
                </p>
                <p>
                  <b style={{ width: '36%' }} /> Desktop <strong>36%</strong>
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="v3-pricing-section v2-shell" id="gratuito">
          <div className="v3-section-heading">
            <h2>PuntaQui è gratuito.</h2>
            <p>
              Crea QR dinamici, programma le destinazioni e consulta le statistiche senza
              abbonamenti.
            </p>
          </div>
          <div className="v3-includes">
            <span>QR personalizzati e logo</span>
            <span>Programmazione oraria</span>
            <span>Statistiche a 90 giorni</span>
            <span>URL brevi su pqui.it</span>
          </div>
          <p>
            Fino a 250 link non archiviati per account e 20 destinazioni per link. I limiti
            proteggono la disponibilità del servizio.
          </p>
          <Link href="/gratuito" className="v2-text-link">
            Funzioni e limiti di utilizzo <Icon name="arrow" size={16} />
          </Link>
        </section>

        <section className="v3-faq-section v2-shell">
          <div className="v3-faq">
            <h2>Domande frequenti</h2>
            {FAQS.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
          <aside className="v3-cta-card">
            <span className="v3-cta-glow" aria-hidden="true" />

            <h2>Crea il tuo QR dinamico</h2>
            <p>
              Scegli un indirizzo breve su pqui.it, aggiungi il logo e scarica il QR in PNG o SVG.
            </p>
            <div className="v2-actions">
              <Link
                href={session ? '/links/new' : '/registrazione'}
                className="v2-button v2-button-primary"
              >
                {session ? 'Crea un QR' : 'Registrati gratis'} <Icon name="arrow" size={17} />
              </Link>
              <Link href="/funzionalita" className="v2-button v2-button-secondary">
                Scopri le funzionalità
              </Link>
            </div>
          </aside>
        </section>
        <div className="v2-shell">
          <ToolLinks />
          <p className={styles.contact}>
            Vuoi PuntaQui sul tuo dominio o per la tua azienda?{' '}
            <span
              dangerouslySetInnerHTML={{
                __html:
                  '<!--email_off--><a href="mailto:info@example.org?subject=PuntaQui%20su%20misura">Contattami</a><!--/email_off-->',
              }}
            />
          </p>
        </div>
      </main>

      <footer className="v2-footer">
        <div className="v2-shell">
          <BrandLogoDirectional />
          <span>Stampa una volta. Cambia quando vuoi.</span>
          <span>PuntaQui · AGPL-3.0</span>
          <nav>
            <Link href="/privacy">Privacy</Link>
            <Link href="/cookie">Cookie</Link>
            <Link href="/termini">Termini</Link>
            <Link href="/segnala-abuso">Segnala abuso</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
