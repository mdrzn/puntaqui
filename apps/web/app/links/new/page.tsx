import { loadEnv } from '@puntaqui/config';
import { getSession } from '@/lib/auth';
import { AppHeader, SiteHeader, SiteFooter, AccountFooter } from '@/components/site';
import { CreateLinkWorkspace } from '@/components/create-link-workspace';

export const metadata = { title: 'Crea QR' };

const ERROR_MESSAGES: Record<string, string> = {
  invalid_schedule: 'Indica date future valide, con fine successiva all’inizio (ora italiana).',
  invalid_input: 'Verifica gli indirizzi inseriti.',
  invalid_slug: 'Questo slug non è utilizzabile: usa lettere minuscole, numeri e trattini.',
  slug_taken: 'Slug già in uso su questo dominio: scegline un altro.',
  invalid_url: 'URL di destinazione non valido: servono link http(s) pubblici.',
  invalid_design: 'Il template scelto non supera i controlli di leggibilità del QR.',
  host_mancante: 'Dominio di redirect non configurato: esegui il seed del database.',
  feature_unavailable: 'Funzione non disponibile.',
  limit_reached: 'Hai raggiunto il limite di utilizzo. Archivia un link prima di crearne un altro.',
  capacity_reached:
    'Le nuove creazioni sono temporaneamente sospese per disponibilità del servizio. Riprova più tardi.',
  limite: 'Troppe creazioni ravvicinate: attendi prima di riprovare.',
};

export default async function NewLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ errore?: string; riprendi?: string; modello?: string }>;
}) {
  const session = await getSession();
  const { errore, riprendi, modello } = await searchParams;
  const model = modello === 'ristorante' || modello === 'evento' ? modello : '';
  const env = loadEnv();
  const host = env.premiumRedirectHost;

  return (
    <>
      {session === null ? (
        <SiteHeader creator loginUrl={model ? '/login?modello=' + model : '/login'} />
      ) : (
        <AppHeader />
      )}
      <CreateLinkWorkspace
        initialModel={model}
        host={host}
        authenticated={session !== null}
        customizationAllowed={true}
        resumeDraft={riprendi === '1'}
        {...(errore !== undefined
          ? { error: ERROR_MESSAGES[errore] ?? 'Operazione non riuscita.' }
          : {})}
      />
      {session ? <AccountFooter /> : <SiteFooter />}
    </>
  );
}
