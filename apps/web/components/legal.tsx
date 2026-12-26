import type { ReactNode } from 'react';
import { MarketingPage } from './site';

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <MarketingPage>
      <article className="prose">
        <div className="page-hero" style={{ paddingBlockEnd: '0.5rem' }}>
          <p className="eyebrow">Note legali</p>
          <h1>{title}</h1>
          <p className="hint">Ultimo aggiornamento: {updated}</p>
        </div>
        {children}
      </article>
    </MarketingPage>
  );
}
