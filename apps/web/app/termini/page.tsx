import Link from 'next/link';
import { LegalPage } from '@/components/legal';
export const metadata = { title: 'Termini di servizio' };
export default async function TermsPage() {
  return (
    <LegalPage title="Termini di servizio" updated="26 dicembre 2026">
      <p className="notice">
        Per identità e recapiti del gestore consulta l’informativa{' '}
        <Link href="/privacy">Privacy</Link>.
      </p>
      <h2>Il servizio</h2>
      <p>
        PuntaQui è un progetto personale gratuito per creare QR statici e gestire link dinamici. Non
        ci sono abbonamenti, pagamenti o rinnovi a pagamento.
      </p>
      <h2>Account</h2>
      <p>
        Devi avere almeno 18 anni, fornire informazioni corrette e proteggere le credenziali. La
        pubblicazione di link dinamici richiede la verifica dell&apos;email. Puoi usare un indirizzo
        email personale.
      </p>
      <h2>Utilizzo e risorse</h2>
      <p>
        I limiti sono descritti nella pagina <Link href="/gratuito">Servizio gratuito</Link>. Non è
        consentito aggirarli con account multipli o automazioni abusive. Si applica la{' '}
        <Link href="/uso-consentito">policy di uso consentito</Link>.
      </p>
      <h2>Sicurezza e sospensioni</h2>
      <p>
        Le nuove destinazioni e le modifiche vengono verificate prima di essere utilizzate. Sono
        previsti ricontrolli periodici. Link o account possono essere sospesi in caso di abusi,
        rischi per la sicurezza o uso eccessivo delle risorse. Nessun controllo garantisce che una
        pagina esterna sia sempre sicura.
      </p>
      <h2>Disponibilità</h2>
      <p>
        Il servizio può subire interruzioni, limitazioni o cessare. Non è previsto un livello di
        servizio garantito. Conserva una copia dei tuoi URL e dei QR scaricati. I QR statici aprono
        direttamente la destinazione; i QR dinamici dipendono dal servizio di redirect. Restano
        fermi i diritti e le responsabilità previsti dalla legge.
      </p>
      <h2>Cancellazione e contatti</h2>
      <p>
        Puoi cessare l&apos;uso del servizio in ogni momento. Per cancellazione, riesame e
        comunicazioni legali scrivi a{' '}
        <span
          dangerouslySetInnerHTML={{
            __html:
              '<!--email_off--><a href="mailto:info@example.org">info@example.org</a><!--/email_off-->',
          }}
        />
        .
      </p>
      <h2>Modifiche</h2>
      <p>
        Le modifiche sostanziali alle condizioni saranno comunicate tramite sito, dashboard o email
        secondo quanto richiesto dalla normativa applicabile.
      </p>
    </LegalPage>
  );
}
