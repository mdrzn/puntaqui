import type { ReactNode } from 'react';
import type { SmartLinkDetail } from '@puntaqui/db';
import Link from 'next/link';
import { BrandLogo } from '@/components/brand';
import { Icon } from '@/components/icons';
import { ThemeSwitch } from '@/components/theme-switch';
import { CopyLink } from './workspace-controls';
import './workspace.css';

export const SECTIONS = [
  { id: 'panoramica', label: 'Panoramica' },
  { id: 'destinazioni', label: 'Destinazioni' },
  { id: 'programmazione', label: 'Programmazione' },
  { id: 'qr', label: 'QR e stampa' },
  { id: 'impostazioni', label: 'Impostazioni' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export const STATUS_LABELS: Record<string, string> = {
  draft: 'Bozza',
  published: 'Attivo',
  paused: 'In pausa',
  archived: 'Archiviato',
};

export function WorkspaceBar() {
  return (
    <header className="manage-bar">
      <nav className="shell" aria-label="Area riservata">
        <Link href="/" className="wordmark">
          <BrandLogo compact />
        </Link>
        <Link href="/dashboard">I miei link</Link>
        <Link href="/links/new" aria-label="Nuovo QR">
          <Icon name="plus" size={17} /> Nuovo<span> QR</span>
        </Link>
        <ThemeSwitch />
      </nav>
    </header>
  );
}

const tabs = [...SECTIONS.slice(0, 4), { id: 'stats', label: 'Statistiche' }, SECTIONS[4]];

export function WorkspaceHeader({
  link,
  section,
  ruleCount,
  live,
  children,
}: {
  link: SmartLinkDetail;
  section: SectionId | 'stats';
  ruleCount: number;
  live: boolean;
  children?: ReactNode;
}) {
  const shortUrl = `https://${link.hostname}/${link.slug}`;
  const state = link.status === 'published' && !live ? 'blocked' : link.status;
  return (
    <>
      <header className="manage-heading">
        <div>
          <div className="manage-title">
            <h1>{link.title}</h1>
            <span className={`tag tag-${state}`}>
              {state === 'blocked' ? 'Non disponibile' : STATUS_LABELS[state]}
            </span>
          </div>
          <CopyLink url={shortUrl} />
        </div>
        {(children || live) && (
          <div className="manage-actions">
            {live && (
              <a href={shortUrl} className="btn btn-ghost" target="_blank" rel="noreferrer">
                Apri il link <Icon name="external" size={16} />
              </a>
            )}
            {children}
          </div>
        )}
      </header>
      <nav className="workspace-tabs" aria-label="Gestione Smart Link">
        {tabs.map(({ label, id }) => {
          const count =
            id === 'destinazioni'
              ? link.destinations.length
              : id === 'programmazione'
                ? ruleCount
                : undefined;
          return (
            <Link
              key={id}
              href={id === 'stats' ? `/links/${link.id}/stats` : `/links/${link.id}?sezione=${id}`}
              aria-current={section === id ? 'page' : undefined}
            >
              {id === 'programmazione' ? (
                <>
                  <span className="tab-full">{label}</span>
                  <span className="tab-short">Orari</span>
                </>
              ) : (
                label
              )}
              {count !== undefined && <span className="tab-count">{count}</span>}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
