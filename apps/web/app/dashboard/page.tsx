import Link from 'next/link';
import { listScanCounts, listSmartLinks } from '@puntaqui/db';
import { logoutAction } from '@/app/actions';
import { getOwnWorkspace, requireSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { computeLiveState } from '@/lib/resolution';
import { BrandLogo } from '@/components/brand';

export const metadata = { title: 'I miei link' };
export const dynamic = 'force-dynamic';

const STATUS_LABELS: Record<string, string> = {
  draft: 'Bozza',
  published: 'Attivo',
  paused: 'In pausa',
  archived: 'Archiviato',
};

export default async function DashboardPage() {
  const session = await requireSession();
  const workspace = await getOwnWorkspace(session.user.id);
  const ctx = { db: getDb(), actorUserId: session.user.id };
  const rows = await listSmartLinks(ctx, { workspaceId: workspace.id });
  const scanCounts = await listScanCounts(ctx, { workspaceId: workspace.id });
  const links = rows
    .filter((row) => row.status !== 'archived')
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <>
      <header className="shell topbar app-topbar">
        <Link href="/" className="wordmark">
          <BrandLogo compact />
        </Link>
        <nav>
          {session.user.isPlatformAdmin && <Link href="/admin">Amministrazione</Link>}
          <Link href="/links/new">Nuovo QR dinamico</Link>
          <form action={logoutAction} style={{ display: 'inline' }}>
            <button type="submit" className="btn btn-ghost btn-small">
              Esci
            </button>
          </form>
        </nav>
      </header>
      <main className="shell">
        <h1>I miei link</h1>

        <p className="hint">
          {!workspace.emailVerifiedAt && (
            <>
              <Link href="/verifica-email">Verifica l’email per pubblicare i tuoi QR.</Link>{' '}
            </>
          )}
          Tutte le funzioni sono gratuite.{' '}
          <Link href="/gratuito">Funzioni e limiti di utilizzo</Link>.
        </p>

        {links.length === 0 ? (
          <div className="empty">
            <h2>Cosa vuoi creare?</h2>
            <p>
              Il tuo QR dinamico include un link breve. Puoi cambiare la destinazione anche dopo la
              stampa.
            </p>
            <Link href="/links/new" className="btn btn-accent">
              Crea un QR dinamico
            </Link>
            <div className="creator-shortcuts">
              <Link href="/links/new?modello=ristorante">Menu con orari</Link>
              <Link href="/links/new?modello=evento">QR per evento</Link>
              <Link href="/generatore-qr-code-gratis">QR statico</Link>
            </div>
          </div>
        ) : (
          <ul className="board" style={{ marginTop: '1.5rem' }}>
            {links.map((link) => {
              const live = computeLiveState(link.compiledConfig, link.timezone);
              const isLive = link.status === 'published' && live.kind === 'redirect';
              return (
                <li key={link.id}>
                  <Link href={`/links/${link.id}`} className="board-row">
                    <div>
                      <div className="slug">
                        <small>{link.hostname}/</small>
                        {link.slug}
                      </div>
                      <div className="hint">{link.title}</div>
                    </div>
                    <div>
                      <div className="cell-label">Punta ora a</div>
                      <div className="now">
                        <span className={isLive ? 'dot' : 'dot dot-off'} aria-hidden />
                        <span>{live.activeLabel ?? live.reasonLabel}</span>
                      </div>
                    </div>
                    <div>
                      <div className="cell-label">Prossimo cambio</div>
                      <div className="num">
                        {live.next[0] !== undefined
                          ? `${live.next[0].whenLabel} → ${live.next[0].destinationLabel}`
                          : '—'}
                      </div>
                      <div className="hint num">
                        {scanCounts[link.id]?.today ?? 0} scansioni oggi ·{' '}
                        {scanCounts[link.id]?.last30Days ?? 0} in 30 gg
                      </div>
                    </div>
                    <span className={`tag tag-${link.status}`}>
                      {STATUS_LABELS[link.status] ?? link.status}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
