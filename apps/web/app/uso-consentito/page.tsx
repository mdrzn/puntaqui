import Link from 'next/link';
import { LegalPage } from '@/components/legal';

export const metadata = { title: 'Uso consentito' };

export default async function AupPage() {
  return (
    <LegalPage title="Policy di uso consentito" updated="20 settembre 2026">
      <h2>Ambito</h2>
      <p>
        Chi inquadra un QR PuntaQui deve arrivare dove si aspetta di arrivare, in sicurezza. Ogni
        uso del servizio che tradisce questa aspettativa è vietato.
      </p>

      <h2>Usi vietati</h2>
      <p>È vietato usare PuntaQui per creare o gestire link che portino a:</p>
      <ul>
        <li>phishing, furto di credenziali o di dati di pagamento;</li>
        <li>malware, software indesiderato o download ingannevoli;</li>
        <li>
          impersonificazione di persone, aziende, banche, servizi pubblici o dello stesso PuntaQui,
          anche solo nello slug del link;
        </li>
        <li>campagne di spam o comunicazioni non richieste su larga scala;</li>
        <li>contenuti illegali secondo la legge italiana o dell&rsquo;Unione Europea;</li>
        <li>truffe finanziarie o frodi verso servizi pubblici;</li>
        <li>elusione di controlli di sicurezza, filtri o blocchi di altre piattaforme;</li>
        <li>catene di redirect che nascondono la destinazione reale.</li>
      </ul>

      <h2>Risorse condivise</h2>
      <p>
        Si applicano i <Link href="/gratuito">limiti di utilizzo</Link>. Sono vietati la creazione
        massiva abusiva, il consumo intenzionale delle risorse e l&apos;uso di account multipli per
        aggirare i limiti. Questi comportamenti possono comportare la sospensione dell&apos;account.
      </p>
      <h2>Controlli e conseguenze</h2>
      <p>
        Le destinazioni possono essere verificate alla pubblicazione e ricontrollate nel tempo. Gli
        slug che imitano marchi o servizi sensibili possono essere riservati. In caso di violazione
        possiamo sospendere il link o l&rsquo;account senza preavviso; nei casi previsti dalla legge
        collaboriamo con le autorità competenti.
      </p>

      <h2>Segnalazioni</h2>
      <p>
        Chiunque può segnalare un link sospetto dalla pagina{' '}
        <Link href="/segnala-abuso">Segnala un abuso</Link>. Le segnalazioni fondate vengono gestite
        con priorità.
      </p>

      <h2>Riesame</h2>
      <p>
        Puoi chiedere il riesame di una sospensione scrivendo a{' '}
        <span
          dangerouslySetInnerHTML={{
            __html:
              '<!--email_off--><a href="mailto:info@example.org">info@example.org</a><!--/email_off-->',
          }}
        />
        .
      </p>
    </LegalPage>
  );
}
