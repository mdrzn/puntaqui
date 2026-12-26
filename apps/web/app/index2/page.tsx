import { ThemeSwitch } from '@/components/theme-switch';
import Image from 'next/image';
import Link from 'next/link';
import type { Metadata } from 'next';
import { DEFAULT_QR_DESIGN, renderQrSvg } from '@puntaqui/qr';
import { BrandLogo } from '@/components/brand';
import { Icon, type IconName } from '@/components/icons';

export const metadata: Metadata = {
  title: 'Homepage alternativa',
  description:
    'Una seconda proposta visiva per PuntaQui: QR dinamici, programmazione e statistiche.',
  robots: { index: false, follow: true },
};

const MOMENTS = [
  { time: '06:00', end: '11:59', title: 'Colazione', note: 'Menu del mattino', tone: 'amber' },
  { time: '12:00', end: '16:59', title: 'Pranzo', note: 'Menu pranzo', tone: 'green' },
  { time: '17:00', end: '23:59', title: 'Cena', note: 'Menu serale', tone: 'coral' },
] as const;

const FEATURES = [
  ['clock', 'Programma', 'Giorni, orari e periodi speciali scelgono la destinazione corretta.'],
  ['pen', 'Aggiorna', 'Correggi o sostituisci un link senza ristampare il codice.'],
  ['chart', 'Comprendi', 'Segui scansioni, sorgenti e dispositivi con dati minimizzati.'],
  ['shield', 'Proteggi', 'Verifiche delle destinazioni e HTTPS sempre attivo.'],
] satisfies ReadonlyArray<readonly [IconName, string, string]>;

export default function AlternativeHomePage() {
  const qrSvg = renderQrSvg('https://pqui.it/aperitivo?src=qr', {
    ...DEFAULT_QR_DESIGN,
    foreground: '#172045',
    background: '#ffffff',
    moduleShape: 'rounded',
    finderShape: 'rounded',
  });

  return (
    <div className="v2-page">
      <header className="v2-header">
        <div className="v2-shell v2-nav">
          <Link href="/index2" className="v2-logo-link">
            <BrandLogo />
          </Link>
          <nav className="v2-main-nav" aria-label="Navigazione proposta alternativa">
            <a href="#prodotto">Prodotto</a>
            <a href="#casi">Casi d&rsquo;uso</a>
            <a href="#come-funziona">Come funziona</a>
            <Link href="/gratuito">Servizio gratuito</Link>
          </nav>
          <nav className="v2-account-nav" aria-label="Account">
            <ThemeSwitch />
            <Link href="/login">Accedi</Link>
            <Link href="/links/new" className="v2-button v2-button-primary">
              Crea un QR <Icon name="arrow" size={16} />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="v2-hero v2-shell">
          <div className="v2-hero-copy">
            <span className="v2-kicker">
              <Icon name="spark" size={15} /> Un QR che lavora nel tempo
            </span>
            <h1>
              Dai valore a<br />
              <em>ogni scansione.</em>
            </h1>
            <p>
              Un QR dinamico che puoi cambiare, programmare e comprendere. Il materiale resta,
              PuntaQui lo mantiene utile.
            </p>
            <div className="v2-actions">
              <Link href="/links/new" className="v2-button v2-button-primary">
                Crea il primo QR <Icon name="arrow" size={18} />
              </Link>
              <a href="#come-funziona" className="v2-button v2-button-secondary">
                <Icon name="play" size={18} /> Guardalo in azione
              </a>
            </div>
          </div>

          <div className="v2-hero-visual" aria-label="Un QR collegato a diversi momenti">
            <span className="v2-orbit" aria-hidden="true" />
            <span className="v2-shape v2-shape-coral" aria-hidden="true" />
            <span className="v2-shape v2-shape-amber" aria-hidden="true" />
            <div className="v2-qr-card">
              <div dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <strong>pqui.it/aperitivo</strong>
              <span>Lo stesso QR, sempre</span>
            </div>
            <div className="v2-signal-card v2-signal-one">
              <span className="v2-signal-icon">
                <Icon name="restaurant" />
              </span>
              <strong>Menu aggiornato</strong>
            </div>
            <div className="v2-signal-card v2-signal-two">
              <span className="v2-signal-icon">
                <Icon name="chart" />
              </span>
              <strong>Scansione misurata</strong>
            </div>
            <div className="v2-signal-card v2-signal-three">
              <span className="v2-signal-icon">
                <Icon name="calendar" />
              </span>
              <strong>Orario cambiato</strong>
            </div>
            <div className="v2-signal-card v2-signal-four">
              <span className="v2-signal-icon">
                <Icon name="shield" />
              </span>
              <strong>Link verificato</strong>
            </div>
          </div>
        </section>

        <section className="v2-proof v2-shell" aria-label="Vantaggi principali">
          <div>
            <span className="v2-proof-icon">
              <Icon name="link" />
            </span>
            <strong>Scansioni illimitate</strong>
          </div>
          <div>
            <span className="v2-proof-icon v2-proof-coral">
              <Icon name="pen" />
            </span>
            <strong>Aggiorna quando vuoi</strong>
          </div>
          <div>
            <span className="v2-proof-icon v2-proof-plum">
              <Icon name="chart" />
            </span>
            <strong>Statistiche utili</strong>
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
              <Link href="/soluzioni">
                <Icon name="restaurant" /> Ristoranti e caffè <Icon name="arrow" />
              </Link>
              <Link href="/soluzioni">
                <Icon name="package" /> Prodotti e packaging <Icon name="arrow" />
              </Link>
              <Link href="/soluzioni">
                <Icon name="event" /> Eventi e strutture <Icon name="arrow" />
              </Link>
            </div>
          </div>
        </section>

        <section className="v2-story v2-shell" id="prodotto">
          <div className="v2-story-copy">
            <p className="v2-eyebrow">Stampa una volta</p>
            <h2>
              Il QR statico invecchia.
              <br />
              <em>PuntaQui cambia con te.</em>
            </h2>
            <p>Quando cambia un&rsquo;informazione, non dovrebbe ricominciare anche la stampa.</p>
            <ul>
              <li>
                <span>×</span> Link rotto quando la pagina cambia
              </li>
              <li>
                <span>×</span> Nuovi costi e tempi di ristampa
              </li>
              <li>
                <span>×</span> Materiali già distribuiti da sostituire
              </li>
            </ul>
          </div>
          <div className="v2-compare-panel">
            <article className="v2-compare-static">
              <span className="v2-compare-tag">QR statico</span>
              <div className="v2-paper-qr" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <strong>Bloccato nel passato</strong>
              <p>Se cambia il link, devi ristampare.</p>
              <span className="v2-bad">× Non modificabile</span>
            </article>
            <span className="v2-versus">VS</span>
            <article className="v2-compare-smart">
              <span className="v2-compare-tag">Smart Link PuntaQui</span>
              <div className="v2-phone-qr" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <strong>Pronto per oggi</strong>
              <p>Aggiorni in pochi secondi.</p>
              <span className="v2-good">✓ Sempre rilevante</span>
            </article>
          </div>
        </section>

        <section className="v2-story v2-story-reverse v2-shell" id="come-funziona">
          <div className="v2-story-copy">
            <p className="v2-eyebrow">Un QR, molti momenti</p>
            <h2>
              La destinazione giusta, <em>al momento giusto.</em>
            </h2>
            <p>
              Programma contenuti diversi durante la giornata. Il QR stampato non cambia mai, la
              pagina aperta sì.
            </p>
            <ul className="v2-positive-list">
              <li>
                <span>✓</span> Colazione, pranzo, cena e occasioni speciali
              </li>
              <li>
                <span>✓</span> Regole automatiche per giorno e orario
              </li>
              <li>
                <span>✓</span> Override immediato quando serve
              </li>
            </ul>
          </div>
          <div className="v2-schedule-panel">
            <div className="v2-schedule-track" aria-hidden="true" />
            <div className="v2-schedule-head">
              <span>6:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>24:00</span>
            </div>
            <div className="v2-moments">
              {MOMENTS.map((moment) => (
                <article className={`v2-moment v2-moment-${moment.tone}`} key={moment.title}>
                  <span className="v2-moment-dot" />
                  <div>
                    <strong>{moment.title}</strong>
                    <small>
                      {moment.time} — {moment.end}
                    </small>
                    <p>{moment.note}</p>
                  </div>
                </article>
              ))}
              <article className="v2-schedule-qr">
                <div dangerouslySetInnerHTML={{ __html: qrSvg }} />
                <strong>Il QR non cambia</strong>
                <span className="v2-live">
                  <i /> Attivo
                </span>
              </article>
            </div>
          </div>
        </section>

        <section className="v2-story v2-shell">
          <div className="v2-story-copy">
            <p className="v2-eyebrow">Comprendi ogni scansione</p>
            <h2>
              Numeri leggibili. <em>Decisioni migliori.</em>
            </h2>
            <p>
              Vedi l&rsquo;andamento delle scansioni e quali campagne funzionano, senza cookie e
              senza costruire profili individuali.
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
              <span>Ultimi 30 giorni</span>
            </div>
            <svg
              className="v2-line-chart"
              viewBox="0 0 680 210"
              role="img"
              aria-label="Esempio di andamento delle scansioni"
            >
              <defs>
                <linearGradient id="v2-chart-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#3453ff" stopOpacity=".23" />
                  <stop offset="1" stopColor="#3453ff" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path className="v2-chart-grid" d="M20 40H660M20 90H660M20 140H660M20 190H660" />
              <path
                className="v2-chart-area"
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
                  <b style={{ width: '23%' }} /> Desktop <strong>23%</strong>
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="v2-features v2-shell">
          <div className="v2-section-heading">
            <div>
              <p className="v2-eyebrow">Tutto nello stesso posto</p>
              <h2>Semplice davanti. Solido dietro.</h2>
            </div>
            <Link href="/funzionalita" className="v2-text-link">
              Tutte le funzionalità <Icon name="arrow" size={16} />
            </Link>
          </div>
          <div className="v2-feature-grid">
            {FEATURES.map(([icon, title, text]) => (
              <article key={title}>
                <span>
                  <Icon name={icon} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="v2-final-cta v2-shell">
          <div>
            <p className="v2-eyebrow">Pronto quando lo sei tu</p>
            <h2>
              Cambia destinazione.
              <br />
              Non cambiare il QR.
            </h2>
            <p>Raccontaci dove vuoi usarlo: prepariamo insieme il primo Smart Link.</p>
          </div>
          <div className="v2-final-actions">
            <Link href="/links/new" className="v2-button v2-button-primary">
              Crea un QR <Icon name="arrow" size={18} />
            </Link>
            <Link href="/" className="v2-button v2-button-secondary">
              Confronta la homepage attuale
            </Link>
          </div>
        </section>
      </main>

      <footer className="v2-footer">
        <div className="v2-shell">
          <BrandLogo />
          <span>Stampa una volta. Cambia quando vuoi.</span>
          <span>PuntaQui · AGPL-3.0</span>
          <nav>
            <Link href="/privacy">Privacy</Link>
            <Link href="/termini">Termini</Link>
            <Link href="/segnala-abuso">Segnala abuso</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
