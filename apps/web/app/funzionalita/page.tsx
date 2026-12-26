import Link from 'next/link';
import { CtaBand, MarketingPage, PageHero } from '@/components/site';

export const metadata = { title: 'Funzionalità' };

const PILLARS = [
  {
    href: '/generatore-qr-code-gratis',
    title: 'QR statici',
    text: 'Crea QR per URL, reti Wi-Fi e contatti nel browser. Puoi anche importare un CSV.',
  },
  {
    href: '/qr-dinamici',
    title: 'QR dinamici',
    text: 'Aggiorna la destinazione o aggiungi un logo al tuo QR.',
  },
  {
    href: '/link-brevi',
    title: 'Link brevi',
    text: 'URL corti e leggibili su pqui.it, adatti alla carta stampata quanto a WhatsApp.',
  },
  {
    href: '/programmazione-oraria',
    title: 'Programmazione oraria',
    text: 'Destinazioni diverse per giorno e orario, con fasce a cavallo della mezzanotte e periodi speciali.',
  },
  {
    href: '/analytics',
    title: 'Analytics',
    text: 'Scansioni, andamento giornaliero e provenienza, senza cookie e senza salvare indirizzi IP.',
  },
  {
    href: '/sicurezza',
    title: 'Sicurezza',
    text: 'Controlli sulle destinazioni, link sospetti fermati subito, pagina di verifica pubblica.',
  },
] as const;

export default async function FeaturesPage() {
  return (
    <MarketingPage active="/funzionalita">
      <PageHero
        title="Quale QR ti serve?"
        lead="Per condividere un contenuto fisso puoi scaricare subito un QR statico. Per aggiornare il link, programmarlo o misurare le scansioni scegli un QR dinamico. Entrambi sono gratuiti."
        action={['/generatore-qr-code-gratis', 'Crea un QR statico']}
      />

      <div className="usecase-grid">
        {PILLARS.map((pillar) => (
          <div key={pillar.href}>
            <h3>
              <Link href={pillar.href}>{pillar.title}</Link>
            </h3>
            <p>{pillar.text}</p>
            <p style={{ marginTop: '0.6rem' }}>
              <Link href={pillar.href} className="hint">
                Approfondisci →
              </Link>
            </p>
          </div>
        ))}
      </div>

      <section className="band">
        <h2>Come funziona un link dinamico</h2>
        <div className="steps">
          <div>
            <h3>Un indirizzo stabile</h3>
            <p>
              pqui.it/tuo-nome non cambia mai: è quello che stampi, condividi e metti nei materiali.
            </p>
          </div>
          <div>
            <h3>Più destinazioni</h3>
            <p>
              Dietro allo stesso indirizzo aggiungi fino a 20 destinazioni, per esempio menu,
              promozioni, prenotazioni, moduli.
            </p>
          </div>
          <div>
            <h3>Orari e modifiche manuali</h3>
            <p>
              La programmazione sceglie la destinazione giusta a ogni scansione. E con un click puoi
              forzarne una qualsiasi, senza perdere la pianificazione.
            </p>
          </div>
        </div>
      </section>

      <CtaBand
        title="Vuoi modificare la destinazione dopo la stampa?"
        action={['/qr-code-dinamico-gratis', 'Crea un QR dinamico']}
      />
    </MarketingPage>
  );
}
