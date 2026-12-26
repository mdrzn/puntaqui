import { ThemeSwitch } from '@/components/theme-switch';
import { MobileMenu } from '@/components/mobile-menu';
import { UseCases } from '@/components/use-cases';
import { SiteFooter } from '@/components/site';
import { FreeLimits } from '@/components/free-limits';
import { ScheduleExample } from '@/components/schedule-example';
import { ExampleStats } from '@/components/example-stats';
import Link from 'next/link';
import type { Metadata } from 'next';
import { DEFAULT_QR_DESIGN, renderQrSvg } from '@puntaqui/qr';
import { BrandLogo } from '@/components/brand';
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
    foreground: '#172045',
    background: '#ffffff',
    moduleShape: 'rounded',
    finderShape: 'rounded',
  });

  return (
    <div className={`v2-page v3-page ${styles.home} ${layout.home}`}>
      <header className="v2-header">
        <div className="v2-shell v2-nav">
          <Link href="/" className="v2-logo-link">
            <BrandLogo />
          </Link>
          <nav className="v2-main-nav" aria-label="Navigazione principale">
            <a href="#prodotto">Statico o dinamico</a>
            <a href="#casi">Casi d&rsquo;uso</a>
            <a href="#come-funziona">Come funziona</a>
            <a href="#gratuito">Servizio gratuito</a>
          </nav>
          <nav className="v2-account-nav" aria-label="Account">
            <ThemeSwitch />
            {session ? (
              <Link href="/dashboard" className="v2-button v2-button-primary">
                I miei link <Icon name="arrow" size={16} />
              </Link>
            ) : (
              <>
                <Link href="/login">Accedi</Link>
                <Link href="/registrazione" className="v2-button v2-button-primary">
                  Registrati gratis <Icon name="arrow" size={16} />
                </Link>
              </>
            )}
            <MobileMenu signedIn={session !== null} />
          </nav>
        </div>
      </header>

      <main>
        <section className={`v2-shell ${styles.hero}`}>
          <div className={styles.copy}>
            <h1>
              Stampa il QR.
              <br />
              <em>Cambia il link.</em>
            </h1>
            <p>
              Lo stesso QR sul tavolo apre il menu della colazione, del pranzo o della cena. Prova a
              cambiare orario.
            </p>
            <div className={styles.actions}>
              <Link
                className="v2-button v2-button-primary"
                href={session ? '/links/new' : '/qr-code-dinamico-gratis'}
              >
                Crea un QR dinamico <Icon name="arrow" size={20} />
              </Link>
              <Link href={session ? '/generatore-qr-code-gratis' : '/links/new'}>
                Crea un QR statico
              </Link>
            </div>
            <small>
              100% gratis. <Link href="/progetto">Open source</Link>.
            </small>
          </div>
          <MenuDemo svg={qrSvg} />
        </section>

        <div className="v2-shell">
          <UseCases />
        </div>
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
            <p>Scegli una data per vedere cosa apre il QR sulla locandina del festival.</p>
          </div>
          <div className="v3-schedule-panel">
            <ScheduleExample />
          </div>
          <div className={styles.tryEvent}>
            <Link href="/links/new?modello=evento" className="v2-button v2-button-primary">
              Usa il modello Evento <Icon name="arrow" size={18} />
            </Link>
            <Link href="/programmazione-oraria">Come programmare un QR</Link>
          </div>
        </section>
        <section className="v2-story v2-shell v3-analytics-story">
          <div className="v2-story-copy">
            <h2>Quante volte aprono il tuo link?</h2>
            <p>
              Confronta le scansioni del QR con le aperture del link diretto. Scopri quali
              destinazioni ricevono più visite.
            </p>
            <Link href="/analytics" className="v2-text-link">
              Scopri le statistiche <Icon name="arrow" size={16} />
            </Link>
          </div>
          <ExampleStats />
        </section>
        <div className="v2-shell">
          <FreeLimits />
        </div>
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

      <SiteFooter />
    </div>
  );
}
