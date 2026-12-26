import { CtaBand, MarketingPage, PageHero } from '@/components/site';

export const metadata = { title: 'Link brevi' };

export default async function ShortLinksPage() {
  return (
    <MarketingPage>
      <PageHero
        title="Scegli il tuo indirizzo su pqui.it"
        lead="Incolla un URL lungo e scegli un nome breve, come pqui.it/menu-centro. Puoi cambiare la pagina di arrivo dopo aver condiviso il link."
        action={['/accorcia-link', 'Accorcia un link']}
      />

      <section className="band">
        <h2>Link pqui.it gratuiti</h2>
        <p>
          Con un account verificato puoi scegliere il nome del link e modificarne la destinazione.
          Programmazione, statistiche e personalizzazione QR sono incluse per tutti. Il dominio dei
          redirect è separato dal sito principale.
        </p>
      </section>

      <section className="band">
        <h2>Come scegliere un nome</h2>
        <p className="lead">
          Scegli tu il nome dopo lo slash: minuscole, numeri e trattini. I nomi che imitano banche,
          servizi pubblici o grandi marchi sono bloccati per proteggere chi inquadra. Dopo la
          pubblicazione il nome resta fisso.
        </p>
      </section>

      <CtaBand title="Scegli il nome del link." action={['/accorcia-link', 'Accorcia un link']} />
    </MarketingPage>
  );
}
