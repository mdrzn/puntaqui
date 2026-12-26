import Link from 'next/link';
export const tools = [
  {
    slug: 'generatore-qr-code-gratis',
    title: 'Generatore di QR code gratis',
    type: 'url',
    intro:
      'Incolla un link o scegli il tipo di contenuto. Personalizza il codice e scaricalo in PNG o SVG senza registrarti.',
    tip: 'Quale formato scegliere?',
    detail:
      'Usa il PNG per un documento o una presentazione. Scegli SVG per la tipografia, perché puoi ingrandirlo senza perdere definizione. Per creare più codici insieme usa un CSV con le colonne nome e URL.',
  },
  {
    slug: 'qr-code-wifi',
    title: 'QR code Wi-Fi',
    type: 'wifi',
    intro:
      'Inserisci il nome della rete e la password. Il browser prepara il QR sul tuo dispositivo, anche per reti nascoste.',
    tip: 'Come condividerlo con gli ospiti',
    detail:
      'Scegli una rete ospiti. Chi vede il QR può leggere la password. Prova il codice con un telefono scollegato dalla rete e ristampalo se cambi le credenziali.',
  },
  {
    slug: 'qr-code-whatsapp',
    title: 'QR code WhatsApp',
    type: 'whatsapp',
    intro:
      'Inserisci il numero con il prefisso internazionale e prepara un messaggio facoltativo per chi apre la chat.',
    tip: 'Il messaggio parte subito?',
    detail:
      'WhatsApp apre la conversazione. Chi scansiona può modificare il testo e scegliere se inviarlo. Per un tavolo puoi suggerire “Vorrei prenotare per 2 persone”.',
  },
  {
    slug: 'qr-code-pdf',
    title: 'QR code per PDF',
    type: 'pdf',
    intro:
      'Incolla il link pubblico del PDF per condividere un catalogo, un listino o un documento.',
    tip: 'Come verificare il collegamento',
    detail:
      'Apri il PDF in una finestra privata e verifica che sia leggibile senza accesso. Se a ogni aggiornamento il file riceve un nuovo URL, crea un QR dinamico prima di stampare.',
  },
  {
    slug: 'qr-code-menu-ristorante',
    title: 'QR code per il menu del ristorante',
    type: 'url',
    intro:
      'Collega il menu online oppure usa il modello Ristorante per alternare pranzo, cena e prenotazioni con lo stesso QR.',
    tip: 'Cosa succede fuori orario?',
    detail:
      'Puoi scegliere la pagina di prenotazione come destinazione predefinita e assegnare ai due menu le rispettive fasce. Controlla il risultato simulando una scansione prima della stampa.',
    model: 'ristorante',
  },
  {
    slug: 'qr-code-biglietto-da-visita',
    title: 'QR code per biglietti da visita',
    type: 'vcard',
    intro:
      'Crea una vCard con nome, telefono, azienda e indirizzo email. Chi scansiona può salvare il contatto in rubrica.',
    tip: 'Prima di stampare i biglietti',
    detail:
      'Verifica che il telefono riconosca nome e prefisso internazionale. I dati della vCard sono scritti nel QR e restano leggibili anche senza connessione.',
  },
  {
    slug: 'qr-code-con-logo',
    title: 'QR code con logo gratis',
    type: 'url',
    intro:
      'Scegli i colori e prepara il link. Per inserire il logo salva un QR dinamico con un account gratuito e apri QR e stampa.',
    tip: 'Come aggiungere il logo',
    detail:
      'Carica il logo nella scheda del QR dinamico. PuntaQui verifica la leggibilità del risultato. Lascia libero il margine esterno e prova una stampa nelle dimensioni finali.',
    smart: true,
  },
  {
    slug: 'qr-code-dinamico-gratis',
    title: 'QR code dinamico gratis',
    type: 'url',
    intro:
      'Scegli un indirizzo breve su pqui.it. Potrai cambiare la destinazione, programmare orari e consultare le scansioni per 90 giorni.',
    tip: 'Quando posso stampare?',
    detail:
      'Verifica la tua email, aspetta il controllo della destinazione e pubblica il link. Scarica il QR dinamico dalla dashboard e provalo prima della stampa.',
    smart: true,
  },
  {
    slug: 'accorcia-link',
    title: 'Accorcia un link gratis',
    type: 'url',
    intro:
      'Inserisci l’indirizzo lungo e scegli il nome del link breve. Con un account gratuito puoi modificarne la destinazione in seguito.',
    tip: 'Come condividere il link breve',
    detail:
      'Pubblica il link dopo il controllo della destinazione e copia il suo indirizzo pqui.it. Puoi usarlo in un messaggio o sul tuo profilo e distinguere le aperture dirette dalle scansioni del QR.',
    smart: true,
  },
] as const;
export function ToolLinks() {
  return (
    <details className="tool-index">
      <summary>Altri generatori gratuiti</summary>
      <nav className="qr-tools" aria-label="Generatori gratuiti">
        {tools.map((tool) => (
          <Link key={tool.slug} href={'/' + tool.slug}>
            {tool.title}
          </Link>
        ))}
      </nav>
    </details>
  );
}
