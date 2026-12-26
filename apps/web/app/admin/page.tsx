import { FormActivity } from '@/components/action-feedback';
import { ThemeSwitch } from '@/components/theme-switch';
import { AccountFooter } from '@/components/site';
import Link from 'next/link';
import {
  adminSearch,
  listAdminAbuseReports,
  listAdminSafetyQueue,
  getSafetyBudget,
  type AdminEntityType,
} from '@puntaqui/db';
import { logoutAction } from '@/app/actions';
import {
  setAbuseReportStatusAction,
  setEntitySuspensionAction,
  triggerDestinationRecheckAction,
} from './actions';
import { requirePlatformAdmin } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { BrandLogo } from '@/components/brand';

export const metadata = { title: 'Amministrazione' };
export const dynamic = 'force-dynamic';

function when(value: Date | null): string {
  return value === null
    ? '—'
    : new Intl.DateTimeFormat('it-IT', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'Europe/Rome',
      }).format(value);
}

function SuspensionButton({
  entityType,
  entityId,
  suspended,
  disabled = false,
}: {
  entityType: AdminEntityType;
  entityId: string;
  suspended: boolean;
  disabled?: boolean;
}) {
  return (
    <form action={setEntitySuspensionAction}>
      <FormActivity />
      <input type="hidden" name="entityType" value={entityType} />
      <input type="hidden" name="entityId" value={entityId} />
      <input type="hidden" name="suspended" value={suspended ? 'false' : 'true'} />
      <button type="submit" className="btn btn-ghost btn-small" disabled={disabled}>
        {suspended ? 'Ripristina' : 'Sospendi'}
      </button>
    </form>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; ok?: string; errore?: string }>;
}) {
  const session = await requirePlatformAdmin();
  const { q: rawQuery, ok, errore } = await searchParams;
  const q = typeof rawQuery === 'string' ? rawQuery : '';
  const ctx = { db: getDb(), actorUserId: session.user.id };
  const [results, reports, safety, budget] = await Promise.all([
    adminSearch(ctx, q),
    listAdminAbuseReports(ctx),
    listAdminSafetyQueue(ctx),
    getSafetyBudget(ctx.db),
  ]);

  return (
    <>
      <header className="shell topbar app-topbar">
        <Link href="/" className="wordmark">
          <BrandLogo compact />
        </Link>
        <nav>
          <ThemeSwitch />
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
        <h1>Operazioni piattaforma</h1>
        <p className="hint">Ogni modifica viene registrata nel log di amministrazione.</p>
        <details className="admin-budget">
          <summary>Web Risk · {budget.month}</summary>
          <p>
            Nuovi URL: {budget.new.used} / {budget.new.limit} tentativi. Ricontrolli:{' '}
            {budget.recurring.used} / {budget.recurring.limit} tentativi.
          </p>
          <p className="hint">
            Contatori applicativi persistenti, inclusi gli errori del provider. Le risposte in cache
            non consumano tentativi. Non includono chiamate esterne a questa applicazione.
            Azzeramento: {when(budget.resetsAt)}.
          </p>
        </details>

        {ok !== undefined && <p className="notice">Operazione amministrativa registrata.</p>}
        {errore !== undefined && (
          <p className="notice">Operazione non eseguita ({errore}). Controlla lo stato corrente.</p>
        )}

        <form action="/admin" method="get" className="admin-search">
          <label className="field">
            <span>Cerca utenti, workspace, Smart Link, host o destinazioni</span>
            <input name="q" type="text" defaultValue={q} maxLength={200} />
          </label>
          <button className="btn" type="submit">
            Cerca
          </button>
        </form>

        <nav className="admin-index" aria-label="Sezioni amministrazione">
          <a href="#segnalazioni">Segnalazioni</a>
          <a href="#controlli">Controlli</a>
          <a href="#processi">Processi</a>
          <a href="#utenti">Utenti</a>
          <a href="#workspace">Workspace</a>
          <a href="#link">Link</a>
          <a href="#host">Host</a>
          <a href="#destinazioni">Destinazioni</a>
        </nav>
        <section id="segnalazioni" className="block">
          <h2>Segnalazioni aperte ({reports.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Stato / data</th>
                  <th>URL segnalato</th>
                  <th>Motivo e dettagli</th>
                  <th>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {reports.length === 0 ? (
                  <tr>
                    <td colSpan={4}>Nessuna segnalazione aperta.</td>
                  </tr>
                ) : (
                  reports.map((report) => (
                    <tr key={report.id}>
                      <td>
                        <span className="tag">{report.status}</span>
                        <div className="hint num">{when(report.createdAt)}</div>
                      </td>
                      <td className="admin-break">
                        {report.reportedUrl ?? '—'}
                        {report.hostname !== null && report.slug !== null && (
                          <div className="hint">
                            Collegato a {report.hostname}/{report.slug}
                          </div>
                        )}
                      </td>
                      <td>
                        <strong>{report.reason}</strong>
                        <div className="admin-pre">{report.details ?? '—'}</div>
                        <div className="hint">{report.reporterEmail ?? 'email non fornita'}</div>
                      </td>
                      <td>
                        <div className="actions-row">
                          {(['reviewing', 'resolved', 'dismissed'] as const).map((status) => (
                            <form action={setAbuseReportStatusAction} key={status}>
                              <FormActivity />
                              <input type="hidden" name="reportId" value={report.id} />
                              <input type="hidden" name="status" value={status} />
                              <button className="btn btn-ghost btn-small" type="submit">
                                {status === 'reviewing'
                                  ? 'In revisione'
                                  : status === 'resolved'
                                    ? 'Risolvi'
                                    : 'Ignora'}
                              </button>
                            </form>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section id="controlli" className="block">
          <h2>Destinazioni da controllare ({safety.destinations.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Destinazione</th>
                  <th>Stato</th>
                  <th>Ultimo controllo</th>
                  <th>Scadenza</th>
                </tr>
              </thead>
              <tbody>
                {safety.destinations.length === 0 ? (
                  <tr>
                    <td colSpan={4}>Nessuna decisione pending, fallita o stale.</td>
                  </tr>
                ) : (
                  safety.destinations.map((destination) => (
                    <tr key={destination.destinationVersionId}>
                      <td>
                        <Link href={`/admin/destinations/${destination.destinationId}`}>
                          {destination.label}
                        </Link>
                        <div className="hint admin-break">{destination.hostname}</div>
                      </td>
                      <td>{destination.safetyStatus}</td>
                      <td className="num">{when(destination.checkedAt)}</td>
                      <td className="num">{when(destination.expiresAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section id="processi" className="block">
          <h2>Job sicurezza attivi/falliti ({safety.jobs.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Stato</th>
                  <th>Tentativi</th>
                  <th>Esecuzione / lock</th>
                  <th>Ultimo errore</th>
                </tr>
              </thead>
              <tbody>
                {safety.jobs.length === 0 ? (
                  <tr>
                    <td colSpan={4}>Nessun job attivo o fallito.</td>
                  </tr>
                ) : (
                  safety.jobs.map((job) => (
                    <tr key={job.id}>
                      <td>{job.status}</td>
                      <td className="num">
                        {job.attempts}/{job.maxAttempts}
                      </td>
                      <td className="num">
                        {when(job.runAt)}
                        <div className="hint">lock: {when(job.lockedAt)}</div>
                      </td>
                      <td className="admin-break">{job.lastError ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section id="utenti" className="block">
          <h2>Utenti ({results.users.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Utente</th>
                  <th>Stato</th>
                  <th>Ruolo</th>
                  <th>Azione</th>
                </tr>
              </thead>
              <tbody>
                {results.users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      {user.name ?? '—'}
                      <div className="hint">{user.email}</div>
                    </td>
                    <td>{user.status}</td>
                    <td>{user.isPlatformAdmin ? 'platform admin' : 'cliente'}</td>
                    <td>
                      <SuspensionButton
                        entityType="user"
                        entityId={user.id}
                        suspended={user.status === 'suspended'}
                        disabled={user.id === session.user.id}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="workspace" className="block">
          <h2>Workspace ({results.workspaces.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Workspace</th>
                  <th>Accesso</th>
                  <th>Stato</th>
                  <th>Azione</th>
                </tr>
              </thead>
              <tbody>
                {results.workspaces.map((workspace) => (
                  <tr key={workspace.id}>
                    <td>
                      {workspace.name}
                      <div className="hint">{workspace.ownerEmail}</div>
                    </td>
                    <td>Gratuito, tutte le funzioni</td>
                    <td>{workspace.status}</td>
                    <td>
                      <SuspensionButton
                        entityType="workspace"
                        entityId={workspace.id}
                        suspended={workspace.status === 'suspended'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="link" className="block">
          <h2>Smart Link ({results.smartLinks.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Link</th>
                  <th>Workspace</th>
                  <th>Stato</th>
                  <th>Azione</th>
                </tr>
              </thead>
              <tbody>
                {results.smartLinks.map((link) => (
                  <tr key={link.id}>
                    <td>
                      {link.title}
                      <div className="hint">
                        {link.hostname}/{link.slug}
                      </div>
                    </td>
                    <td>{link.workspaceName}</td>
                    <td>{link.suspendedAt === null ? link.status : 'suspended'}</td>
                    <td>
                      <SuspensionButton
                        entityType="smart_link"
                        entityId={link.id}
                        suspended={link.suspendedAt !== null}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="host" className="block">
          <h2>Host ({results.hosts.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Hostname</th>
                  <th>Tipo</th>
                  <th>Stato</th>
                  <th>Azione</th>
                </tr>
              </thead>
              <tbody>
                {results.hosts.map((host) => (
                  <tr key={host.id}>
                    <td>{host.hostname}</td>
                    <td>{host.type}</td>
                    <td>{host.status}</td>
                    <td>
                      <SuspensionButton
                        entityType="host"
                        entityId={host.id}
                        suspended={host.status === 'suspended'}
                        disabled={host.status === 'disabled'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="destinazioni" className="block">
          <h2>Destinazioni ({results.destinations.length})</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Destinazione</th>
                  <th>Smart Link</th>
                  <th>Stato</th>
                  <th>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {results.destinations.map((destination) => (
                  <tr key={destination.id}>
                    <td>
                      <Link href={`/admin/destinations/${destination.id}`}>
                        {destination.label}
                      </Link>
                      <div className="hint admin-break">{destination.hostname ?? '—'}</div>
                    </td>
                    <td>
                      {destination.redirectHostname}/{destination.linkSlug}
                    </td>
                    <td>
                      {destination.enabled ? 'enabled' : 'disabled'} ·{' '}
                      {destination.safetyStatus ?? 'senza versione'}
                    </td>
                    <td>
                      <form action={triggerDestinationRecheckAction}>
                        <FormActivity label="Avvio verifica…" />
                        <input type="hidden" name="destinationId" value={destination.id} />
                        <button className="btn btn-ghost btn-small" type="submit">
                          Ricontrolla
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <AccountFooter />
    </>
  );
}
