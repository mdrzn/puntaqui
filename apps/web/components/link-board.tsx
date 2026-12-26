'use client';
import { useState } from 'react';
import Link from 'next/link';

type Item = {
  id: string;
  title: string;
  hostname: string;
  slug: string;
  status: string;
  statusLabel: string;
  live: boolean;
  destination: string;
  next: string;
  today: number;
  month: number;
};

export function LinkBoard({ items }: { items: Item[] }) {
  const [query, search] = useState('');
  const [status, filter] = useState('');
  const term = query.trim().toLowerCase();
  const found = items.filter(
    (item) =>
      (!status || status === item.status) &&
      [item.title, item.hostname + '/' + item.slug, item.destination].some((s) =>
        s.toLowerCase().includes(term),
      ),
  );
  return (
    <>
      <div className="board-search">
        <div className="search-box">
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="10.5" cy="10.5" r="7" />
            <path d="m16 16 5 5" />
          </svg>
          <input
            type="search"
            aria-label="Cerca nei miei link"
            placeholder="Cerca per nome, link o destinazione"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <select aria-label="Stato del link" value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">Tutti gli stati</option>
          <option value="published">Attivi</option>
          <option value="draft">Bozze</option>
          <option value="paused">In pausa</option>
        </select>
        <span role="status">
          {found.length} di {items.length}
        </span>
      </div>
      {found.length === 0 ? (
        <div className="empty">
          <p>Nessun link corrisponde alla ricerca.</p>
          <button
            className="btn btn-ghost"
            onClick={() => {
              search('');
              filter('');
            }}
          >
            Azzera filtri
          </button>
        </div>
      ) : (
        <ul className="board">
          {found.map((item) => (
            <li key={item.id}>
              <Link href={'/links/' + item.id} className="board-row">
                <div>
                  <div className="slug">
                    <small>{item.hostname}/</small>
                    {item.slug}
                  </div>
                  <div className="hint">{item.title}</div>
                </div>
                <div>
                  <div className="cell-label">
                    {item.live ? 'Punta ora a' : 'Destinazione prevista'}
                  </div>
                  <div className="now">
                    <span className={item.live ? 'dot' : 'dot dot-off'} aria-hidden />
                    <span>{item.destination}</span>
                  </div>
                </div>
                <div>
                  <div className="cell-label">Aperture</div>
                  <div className="num">
                    {item.today} oggi · {item.month} in 30 giorni
                  </div>
                  {item.live && item.next && (
                    <div className="hint num">Prossimo cambio {item.next}</div>
                  )}
                </div>
                <span className={'tag tag-' + item.status}>{item.statusLabel}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
