'use client';
import { useState } from 'react';
import { Icon } from './icons';
import styles from './example-stats.module.css';

const periods = [7, 30, 90] as const;
const days = Array.from({ length: 90 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 3, i + 1)).toISOString().slice(0, 10);
  return {
    date,
    qr: 7 + ((i * 17) % 23) + Math.floor(i / 4) + (i % 7 > 4 ? 24 : 0),
    direct: 3 + ((i * 7) % 13) + Math.floor(i / 12),
  };
});
const format = new Intl.NumberFormat('it-IT');
function label(date: string) {
  return date.slice(8) + '/' + date.slice(5, 7);
}
function sum(rows: typeof days) {
  return rows.reduce((acc, row) => ({ qr: acc.qr + row.qr, direct: acc.direct + row.direct }), {
    qr: 0,
    direct: 0,
  });
}

export function ExampleStats({ expanded = false }: { expanded?: boolean }) {
  const [period, setPeriod] = useState<(typeof periods)[number]>(7);
  const rows = days.slice(-period);
  const totals = sum(rows);
  const step = period === 7 ? 1 : period === 30 ? 3 : 6;
  const bars = Array.from({ length: period / step }, (_, i) => {
    const part = rows.slice(i * step, (i + 1) * step);
    const from = label(part[0]!.date);
    return { title: step === 1 ? from : from + ' – ' + label(part.at(-1)!.date), ...sum(part) };
  });
  const max = Math.max(...bars.map((b) => b.qr + b.direct));
  const csv = [
    'Data,QR,Link diretto,Totale',
    ...rows.map((d) => [d.date, d.qr, d.direct, d.qr + d.direct].join(',')),
  ].join('\r\n');
  return (
    <section className={styles.panel} aria-label="Statistiche di esempio">
      <div className={styles.head}>
        <strong>Dati di esempio</strong>
        <div role="group" aria-label="Periodo di esempio">
          {periods.map((n) => (
            <button type="button" aria-pressed={period === n} key={n} onClick={() => setPeriod(n)}>
              {n} giorni
            </button>
          ))}
        </div>
      </div>
      <dl key={period} aria-live="polite" aria-atomic="true">
        <div>
          <dt>Aperture</dt>
          <dd>{format.format(totals.qr + totals.direct)}</dd>
        </div>
        <div>
          <dt>Dal QR</dt>
          <dd>{format.format(totals.qr)}</dd>
        </div>
        <div>
          <dt>Dal link</dt>
          <dd>{format.format(totals.direct)}</dd>
        </div>
      </dl>
      <div
        className={styles.chart}
        role="list"
        aria-label={step === 1 ? 'Aperture giornaliere' : 'Aperture ogni ' + step + ' giorni'}
      >
        {bars.map((b) => (
          <div
            role="listitem"
            key={b.title}
            tabIndex={0}
            aria-label={b.title + ', ' + b.qr + ' dal QR, ' + b.direct + ' dal link'}
          >
            <div style={{ height: ((b.qr + b.direct) * 100) / max + '%' }}>
              <span style={{ height: (b.direct * 100) / (b.qr + b.direct) + '%' }} />
            </div>
            <span aria-hidden="true">
              {b.title}
              <br />
              {b.qr} dal QR · {b.direct} dal link
            </span>
          </div>
        ))}
      </div>
      <div className={styles.axis}>
        <span>{label(rows[0]!.date)}</span>
        {step === 1 ? 'Aperture al giorno' : 'Aperture ogni ' + step + ' giorni'}
        <span>{label(rows.at(-1)!.date)}</span>
      </div>
      {expanded && (
        <a
          className={styles.csv}
          href={'data:text/csv;charset=utf-8,' + encodeURIComponent(csv)}
          download={'esempio-puntaqui-' + period + '-giorni.csv'}
        >
          <Icon name="download" size={18} />
          Scarica il CSV di esempio
        </a>
      )}
    </section>
  );
}
