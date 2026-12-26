import { FormActivity } from '@/components/action-feedback';
import { ThemeSwitch } from '@/components/theme-switch';
import { AccountFooter } from '@/components/site';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminOperationError, getAdminDestinationDetail } from '@puntaqui/db';
import { logoutAction } from '@/app/actions';
import { triggerDestinationRecheckAction } from '@/app/admin/actions';
import { BrandLogo } from '@/components/brand';
import { requirePlatformAdmin } from '@/lib/auth';
import { getDb } from '@/lib/db';

export const metadata = { title: 'Dettaglio sicurezza destinazione' };
export const dynamic = 'force-dynamic';

function when(value: Date | null): string {
  return value === null
    ? '—'
    : new Intl.DateTimeFormat('it-IT', {
        dateStyle: 'short',
        timeStyle: 'medium',
        timeZone: 'Europe/Rome',
      }).format(value);
}

export default async function AdminDestinationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; errore?: string }>;
}) {
  const session = await requirePlatformAdmin();
  const { id } = await params;
  const { ok, errore } = await searchParams;
  let detail;
  try {
    detail = await getAdminDestinationDetail({ db: getDb(), actorUserId: session.user.id }, id);
  } catch (error) {
    if (error instanceof AdminOperationError && error.code === 'not_found') notFound();
    throw error;
  }

  return (
    <>
      <header className="shell topbar app-topbar">
        <Link href="/" className="wordmark">
          <BrandLogo compact />
        </Link>
        <nav>
          <ThemeSwitch />
          <Link href="/admin">Amministrazione</Link>
          <Link href="/dashboard">Dashboard</Link>
          <form action={logoutAction} style={{ display: 'inline' }}>
            <FormActivity label="Uscita…" />
            <button type="submit" className="btn btn-ghost btn-small">
              Esci
            </button>
          </form>
        </nav>
      </header>
      <main className="shell">
        <p className="eyebrow" style={{ marginTop: '1.5rem' }}>
          {detail.destination.workspaceName} · {detail.destination.hostname}/
          {detail.destination.slug}
        </p>
        <h1>{detail.destination.label}</h1>
        <p className="hint">
          Destinazione {detail.destination.enabled ? 'abilitata' : 'disabilitata'} · versione
          corrente <span className="num">{detail.destination.currentVersionId ?? '—'}</span>
        </p>

        {ok !== undefined && <p className="notice">Ricontrollo accodato o già in coda.</p>}
        {errore !== undefined && <p className="notice">Ricontrollo non accodato ({errore}).</p>}

        <form action={triggerDestinationRecheckAction} style={{ marginTop: '1rem' }}>
          <FormActivity label="Avvio verifica…" />
          <input type="hidden" name="destinationId" value={detail.destination.id} />
          <button className="btn" type="submit">
            Ricontrolla versione corrente
          </button>
        </form>

        <section className="block">
          <h2>Versioni immutabili ({detail.versions.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Creata / versione</th>
                  <th>URL</th>
                  <th>Sicurezza</th>
                  <th>Rete</th>
                </tr>
              </thead>
              <tbody>
                {detail.versions.map((version) => (
                  <tr key={version.id}>
                    <td>
                      <span className="num">{when(version.createdAt)}</span>
                      <div className="hint admin-break">{version.id}</div>
                      {version.id === detail.destination.currentVersionId && (
                        <span className="tag">corrente</span>
                      )}
                    </td>
                    <td className="admin-break">
                      <strong>Originale:</strong> {version.originalUrl}
                      <br />
                      <strong>Normalizzato:</strong> {version.normalizedUrl}
                      <br />
                      <strong>Finale:</strong> {version.finalUrl ?? '—'}
                    </td>
                    <td>
                      <strong>{version.safetyStatus}</strong>
                      <div className="hint">check: {when(version.safetyCheckedAt)}</div>
                      <div className="hint">scadenza: {when(version.safetyExpiresAt)}</div>
                    </td>
                    <td>
                      {version.hostname} · HTTP {version.httpStatus ?? '—'}
                      <div className="hint">health: {when(version.healthCheckedAt)}</div>
                      <details>
                        <summary>Redirect chain</summary>
                        <pre className="admin-json">
                          {JSON.stringify(version.redirectChain ?? [], null, 2)}
                        </pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="block">
          <h2>
            Decisioni append-only ({detail.checksTotal} totali, ultime {detail.checks.length})
          </h2>
          <p className="hint">
            Lo storico conserva ogni esito per audit. Solo la versione corrente e il suo ultimo
            stato determinano se il redirect può essere servito.
          </p>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Controllo</th>
                  <th>Stato</th>
                  <th>Scadenza</th>
                  <th>Dettagli</th>
                </tr>
              </thead>
              <tbody>
                {detail.checks.length === 0 ? (
                  <tr>
                    <td colSpan={4}>Nessuna decisione registrata.</td>
                  </tr>
                ) : (
                  detail.checks.map((check) => (
                    <tr key={check.id}>
                      <td>
                        <span className="num">{when(check.checkedAt)}</span>
                        <div className="hint">{check.provider}</div>
                      </td>
                      <td>
                        {check.status}
                        <div className="hint">{check.failureReason ?? 'nessun errore'}</div>
                      </td>
                      <td className="num">{when(check.expiresAt)}</td>
                      <td>
                        <div className="admin-break">
                          Threat: {JSON.stringify(check.threatTypes)}
                        </div>
                        <details>
                          <summary>Metadati</summary>
                          <pre className="admin-json">
                            {JSON.stringify(check.responseMetadata, null, 2)}
                          </pre>
                        </details>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <AccountFooter />
    </>
  );
}
