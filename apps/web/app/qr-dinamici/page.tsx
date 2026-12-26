import { CtaBand, MarketingPage, PageHero } from '@/components/site';

export const metadata = { title: 'QR dinamici' };

export default async function DynamicQrPage() {
  return (
    <MarketingPage>
      <PageHero
        title="Cambia il link dopo la stampa."
        lead="Il QR contiene un indirizzo breve. Quando aggiorni la destinazione dalla dashboard, chi scansiona lo stesso codice apre la nuova pagina."
        action={['/qr-code-dinamico-gratis', 'Crea un QR dinamico']}
      />

      <section className="band">
        <h2>Come preparare il file</h2>
        <div className="steps">
          <div>
            <h3>Design nei tuoi colori</h3>
            <p>
              Colori del brand, moduli quadrati, arrotondati o a punti, angoli di lettura
              personalizzati e una scritta sotto il codice: «APRI IL MENU», «PRENOTA ORA» o il testo
              che preferisci.
            </p>
          </div>
          <div>
            <h3>Verificato prima del download</h3>
            <p>
              Ogni file viene decodificato automaticamente prima di essere scaricabile. I contrasti
              troppo deboli o i colori invertiti possono impedire la lettura.
            </p>
          </div>
          <div>
            <h3>Pronto per la stampa</h3>
            <p>
              SVG vettoriale per il tipografo e PNG fino a 4096 pixel per tutto il resto, con la
              zona di rispetto corretta già inclusa.
            </p>
          </div>
        </div>
      </section>

      <section className="band">
        <h2>Prima di mandarlo in stampa</h2>
        <p className="lead">
          Pubblica il link, stampa una copia nelle dimensioni finali e prova a inquadrarla con
          telefoni diversi. Controlla che il menu o il documento si apra anche senza accesso.
        </p>
      </section>

      <CtaBand
        title="Prepara il QR da stampare."
        action={['/qr-code-dinamico-gratis', 'Crea un QR dinamico']}
      />
    </MarketingPage>
  );
}
