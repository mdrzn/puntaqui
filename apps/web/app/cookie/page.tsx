import { LegalPage } from '@/components/legal';

export const metadata = { title: 'Cookie policy' };

export default async function CookiePage() {
  return (
    <LegalPage title="Cookie e preferenze" updated="26 dicembre 2026">
      <h2>Dati tecnici</h2>
      <p>
        Il browser conserva il tema chiaro o scuro che scegli finché cambi tema o cancelli i dati
        del sito.
      </p>
      <p>
        Il cookie pq_session mantiene l’accesso per un massimo di 30 giorni o fino al logout. La
        bozza del QR dinamico rimane nella scheda durante la registrazione.
      </p>
      <p>I redirect di pqui.it e puntaqui.com non installano lo script di analisi del sito.</p>
    </LegalPage>
  );
}
