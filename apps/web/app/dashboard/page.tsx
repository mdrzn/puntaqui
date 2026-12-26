import { FormActivity } from '@/components/action-feedback';
import { ThemeSwitch } from '@/components/theme-switch';
import { LinkBoard } from '@/components/link-board';
import { AccountFooter } from '@/components/site';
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
          <ThemeSwitch />
          {session.user.isPlatformAdmin && <Link href="/admin">Amministrazione</Link>}

          <form action={logoutAction} style={{ display: 'inline' }}>
            <FormActivity label="Uscita…" />
            <button type="submit" className="btn btn-ghost btn-small">
              Esci
            </button>
          </form>
        </nav>
      </header>
      <main className="shell">
        <div className="dashboard-title">
          <h1>I miei link</h1>
          {links.length > 0 && (
            <Link href="/links/new" className="btn btn-accent">
              Nuovo QR dinamico
            </Link>
          )}
        </div>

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
              Nuovo QR dinamico
            </Link>
            <div className="creator-shortcuts">
              <Link href="/links/new?modello=ristorante">Menu con orari</Link>
              <Link href="/links/new?modello=evento">QR per evento</Link>
              <Link href="/generatore-qr-code-gratis">QR statico</Link>
            </div>
          </div>
        ) : (
          <LinkBoard
            items={links.map((link) => {
              const live = computeLiveState(link.compiledConfig, link.timezone);
              const next = live.next[0];
              return {
                id: link.id,
                title: link.title,
                slug: link.slug,
                hostname: link.hostname,
                status: link.status,
                statusLabel: STATUS_LABELS[link.status] ?? link.status,
                live: link.status === 'published' && live.kind === 'redirect',
                destination: live.activeLabel ?? live.reasonLabel,
                next: next ? next.whenLabel + ' → ' + next.destinationLabel : '',
                today: scanCounts[link.id]?.today ?? 0,
                month: scanCounts[link.id]?.last30Days ?? 0,
              };
            })}
          />
        )}
      </main>
      <AccountFooter />
    </>
  );
}
