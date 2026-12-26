import Link from 'next/link';
import { findCompiledConfig } from '@puntaqui/db';
import { resolveSmartLink } from '@puntaqui/rules';
import { MarketingPage } from '@/components/site';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Verifica link', robots: { index: false, follow: false } };

/**
 * Public transparency page (handoff §13): shows where a Smart Link points
 * right now — hostname only — without opening the destination. Never exposes
 * internal rules, billing or safety details beyond available/unavailable.
 */
export default async function VerifyPage({
  params,
}: {
  params: Promise<{ host: string; slug: string }>;
}) {
  const { host, slug } = await params;
  const hostname = host.toLowerCase();
  const cleanSlug = slug.toLowerCase();

  const config =
    /^[a-z0-9.-]{1,80}$/.test(hostname) && /^[a-z0-9-]{1,64}$/.test(cleanSlug)
      ? await findCompiledConfig(getDb(), hostname, cleanSlug)
      : null;

  const resolution = config !== null ? resolveSmartLink(config, new Date().toISOString()) : null;
  const destinationHost =
    resolution?.outcome === 'redirect' ? new URL(resolution.url).hostname : null;

  return (
    <MarketingPage>
      <div className="page-hero">
        <p className="eyebrow">Verifica PuntaQui</p>
        <h1 className="num" style={{ wordBreak: 'break-all' }}>
          {hostname}/{cleanSlug}
        </h1>
      </div>

      {config === null ? (
        <p className="lead">
          Questo indirizzo non corrisponde a nessun link PuntaQui attivo. Se lo hai trovato su un
          materiale stampato, il codice potrebbe essere errato o il link rimosso.
        </p>
      ) : destinationHost !== null ? (
        <div className="hero-now" style={{ maxWidth: '38rem' }}>
          <p className="eyebrow" style={{ color: 'var(--safe)' }}>
            ● Link attivo e verificato
          </p>
          <p className="lead" style={{ marginTop: '0.6rem' }}>
            In questo momento questo link porta a una pagina del sito:
          </p>
          <p className="num" style={{ fontSize: '1.4rem', fontWeight: 750 }}>
            {destinationHost}
          </p>
          <p className="hint">
            La destinazione è stata sottoposta ai controlli di sicurezza PuntaQui. Questa pagina non
            apre il sito di destinazione: puoi decidere liberamente se proseguire.
          </p>
        </div>
      ) : (
        <p className="lead">
          Questo link esiste ma non è al momento attivo: non reindirizza verso nessuna destinazione.
        </p>
      )}

      <section className="band">
        <h2>Qualcosa non torna?</h2>
        <p className="lead">
          Se questo link promette qualcosa di diverso da quello che indica questa pagina, oppure la
          destinazione ti sembra pericolosa,{' '}
          <Link href={{ pathname: '/segnala-abuso', query: { link: hostname + '/' + cleanSlug } }}>
            segnalacelo
          </Link>
          : le segnalazioni vengono esaminate con priorità.
        </p>
      </section>
    </MarketingPage>
  );
}
