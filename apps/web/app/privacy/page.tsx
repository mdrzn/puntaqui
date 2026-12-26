import Link from 'next/link';
import { LegalPage } from '@/components/legal';

export const metadata = { title: 'Privacy', robots: { index: false, follow: false } };

export default async function PrivacyPage() {
  return (
    <LegalPage title="Informativa privacy" updated="26 dicembre 2026">
      <h2>1. Titolare del trattamento</h2>
      <p>
        Il titolare del trattamento è{' '}
        {process.env.PRIVACY_CONTROLLER ?? '[titolare da configurare]'}. Per informazioni o per
        esercitare i tuoi diritti scrivi a{' '}
        <span
          dangerouslySetInnerHTML={{
            __html:
              '<!--email_off--><a href="mailto:info@example.org">info@example.org</a><!--/email_off-->',
          }}
        />
        .
      </p>
      <h2>Generatore e visite al sito</h2>
      <p>
        Il generatore statico elabora nel browser i contenuti, compresi password Wi-Fi, contatti e
        CSV. Se scegli di creare un QR dinamico, salviamo temporaneamente nel browser la bozza con
        URL e aspetto e riceviamo i dati necessari alla creazione del link.
      </p>
      <p>
        Se richiedi una soluzione personalizzata usiamo il tuo indirizzo e il contenuto della
        richiesta per rispondere e valutare le misure precontrattuali che hai richiesto. Conserviamo
        la corrispondenza per il tempo necessario alla gestione della richiesta e agli eventuali
        obblighi di legge.
      </p>
      <h2>2. Chi inquadra un QR o clicca un link (visitatori)</h2>
      <ul>
        <li>i redirect non usano cookie né tecnologie di tracciamento equivalenti;</li>
        <li>
          l&rsquo;indirizzo IP è usato solo in modo transitorio (individuazione del Paese, limiti
          anti-abuso) e <strong>non viene salvato</strong> nelle statistiche;
        </li>
        <li>
          per stimare le visite uniche calcoliamo un identificatore pseudonimo che cambia ogni
          giorno e non permette di seguire un visitatore nel tempo;
        </li>
        <li>
          del dispositivo salviamo solo famiglie generiche (es. «smartphone», «iOS»), mai la stringa
          completa del browser;
        </li>
        <li>gli eventi grezzi minimizzati vengono cancellati dopo 90 giorni.</li>
      </ul>
      <p>
        Le finalità sono il funzionamento dei redirect, la produzione di statistiche aggregate e la
        prevenzione degli abusi. La base giuridica è il legittimo interesse del titolare e dei
        clienti a erogare e proteggere il servizio, con dati minimizzati per progettazione.
      </p>

      <h2>3. Account e richieste di accesso</h2>
      <p>
        Per gli account trattiamo email, nome, eventuale nome dell&rsquo;attività, credenziali
        protette mediante hash e i contenuti che inserisci, tra cui link, destinazioni, regole e
        configurazioni QR. Usiamo questi dati per creare e proteggere l&rsquo;account, fornire il
        servizio e comunicare informazioni operative, inclusi recupero password e avvisi sulle
        destinazioni non disponibili. La base giuridica è l&rsquo;esecuzione del contratto o di
        misure precontrattuali. I log di sicurezza sono trattati sulla base del legittimo interesse
        alla protezione del servizio.
      </p>

      <h2>4. Segnalazioni di abuso</h2>
      <p>
        Se segnali un abuso trattiamo il contenuto della segnalazione e, se fornita, la tua email
        per eventuali chiarimenti. La base giuridica è il legittimo interesse alla sicurezza del
        servizio e degli utenti, oltre all&rsquo;adempimento di obblighi di legge quando
        applicabile.
      </p>

      <h2>5. Conservazione</h2>
      <ul>
        <li>Eventi statistici grezzi minimizzati: 90 giorni.</li>
        <li>Aggregati giornalieri: per la durata dell&rsquo;account o fino alla cancellazione.</li>
        <li>
          Log di sicurezza e audit: per il periodo necessario a proteggere il servizio e gestire
          contestazioni.
        </li>
        <li>
          Dati account: per la durata del rapporto e, dopo la chiusura, nei limiti richiesti da
          obblighi legali o dalla gestione di contestazioni.
        </li>
        <li>
          I link di verifica email valgono 24 ore e quelli di recupero password 30 minuti. I token
          vengono conservati in forma di hash fino alla pulizia periodica.
        </li>
      </ul>

      <h2>6. Destinatari e responsabili</h2>
      <p>
        I dati applicativi risiedono su infrastruttura Hetzner in Germania. Cloudflare protegge e
        distribuisce il traffico web. Resend tratta indirizzi email e contenuto dei messaggi quando
        viene usato per le comunicazioni transazionali. Google Web Risk riceve gli URL delle
        destinazioni sottoposte a verifica di sicurezza. Questi fornitori possono trattare dati
        fuori dallo Spazio Economico Europeo applicando i meccanismi di trasferimento previsti dal
        GDPR. I dati non vengono venduti.
      </p>

      <h2>7. I tuoi diritti</h2>
      <p>
        Hai i diritti previsti dagli artt. 15-22 del GDPR, quando applicabili: accesso, rettifica,
        cancellazione, limitazione, portabilità e opposizione. Puoi inoltre chiedere informazioni
        sui destinatari e sui trasferimenti. Per le richieste usa il recapito indicato al punto 1.
        Puoi proporre reclamo al Garante per la protezione dei dati personali.
      </p>

      <h2>8. Ruoli privacy dei clienti</h2>
      <p>
        Il ruolo privacy di PuntaQui e del cliente dipende dall&rsquo;uso concreto del link.
        Eventuali accordi sul trattamento ai sensi dell&rsquo;art. 28 GDPR dipendono dal ruolo
        effettivo delle parti.
      </p>

      <h2>9. Cookie</h2>
      <p>
        Vedi la <Link href="/cookie">cookie policy</Link>: l&rsquo;unico cookie del servizio è
        quello tecnico di sessione della dashboard.
      </p>
    </LegalPage>
  );
}
