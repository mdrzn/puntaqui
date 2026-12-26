import Link from 'next/link';
import { CtaBand, MarketingPage, PageHero } from '@/components/site';

export const metadata = { title: 'Soluzioni' };

const SOLUTIONS = [
  [
    'Ristoranti e bar',
    'Mostra il menu del pranzo o della cena e apri le prenotazioni fuori orario.',
    '/links/new?modello=ristorante',
    'Usa il modello Ristorante',
  ],
  [
    'Hotel e case vacanza',
    'Condividi la rete Wi-Fi degli ospiti con un QR da lasciare in camera.',
    '/qr-code-wifi',
    'Crea un QR Wi-Fi',
  ],
  [
    'Eventi e fiere',
    'Invia chi scansiona ai biglietti, al programma e poi ai materiali in base alle date.',
    '/links/new?modello=evento',
    'Usa il modello Evento',
  ],
  [
    'Negozi',
    'Apri una conversazione con un messaggio già pronto per chiedere la disponibilità.',
    '/qr-code-whatsapp',
    'Prepara una chat WhatsApp',
  ],
  [
    'Campagne stampa',
    'Usa QR distinti per volantini e manifesti. Confronta le aperture nella dashboard.',
    '/analytics',
    'Scopri le statistiche',
  ],
  [
    'Immobiliare',
    'Collega il cartello alla scheda di un immobile. Aggiorna il link dopo la vendita.',
    '/qr-code-dinamico-gratis',
    'Prepara un QR dinamico',
  ],
  [
    'Confezioni e prodotti',
    'Apri le istruzioni da un PDF pubblico. Prova il file prima di stampare.',
    '/qr-code-pdf',
    'Collega un PDF',
  ],
  [
    'Professionisti',
    'Fai salvare nome, numero ed email nella rubrica di chi riceve il biglietto.',
    '/qr-code-biglietto-da-visita',
    'Crea un contatto',
  ],
] as const;
export default async function SolutionsPage() {
  return (
    <MarketingPage active="/soluzioni">
      <PageHero
        title="Cosa vuoi far aprire al tuo QR?"
        lead="Scegli un esempio per provare il generatore con il tipo di contenuto che ti serve."
        action={['/esempio/ristorante/colazione', 'Prova il menu con gli orari']}
      />
      <div className="usecase-grid">
        {SOLUTIONS.map(([title, body, href, label]) => (
          <div key={title}>
            <h3>{title}</h3>
            <p>{body}</p>
            <Link className="case-action" href={href}>
              {label} →
            </Link>
          </div>
        ))}
      </div>
      <CtaBand
        title="Crea il tuo QR gratuito."
        action={['/generatore-qr-code-gratis', 'Apri il generatore']}
      />
    </MarketingPage>
  );
}
