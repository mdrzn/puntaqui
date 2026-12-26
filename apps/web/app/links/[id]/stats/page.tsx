import Link from 'next/link';
import { notFound } from 'next/navigation';
import { entitlementsFor } from '@puntaqui/billing';
import { getLinkStats, getSmartLinkDetail, type StatsPeriodDays } from '@puntaqui/db';
import { BrandLogo } from '@/components/brand';
import { getOwnWorkspace, requireSession } from '@/lib/auth';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Statistiche' };

const PERIODS: StatsPeriodDays[] = [7, 30, 90];
const STATUS_LABELS: Record<string, string> = {
  draft: 'Bozza',
  published: 'Attivo',
  paused: 'In pausa',
  archived: 'Archiviato',
};
const SOURCE_LABELS: Record<string, string> = {
  qr: 'QR',
  direct: 'Link diretto',
  unknown: 'Altro',
};
const DEVICE_LABELS: Record<string, string> = {
  mobile: 'Smartphone',
  tablet: 'Tablet',
  desktop: 'Computer',
  unknown: 'Altro',
};
const dayLabel = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
const numberLabel = new Intl.NumberFormat('it-IT');
const decimalLabel = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function selectedPeriod(value: string | undefined, maximum: 30 | 90): StatsPeriodDays {
  const numeric = Number(value);
  return PERIODS.includes(numeric as StatsPeriodDays) && numeric <= maximum
    ? (numeric as StatsPeriodDays)
    : 30;
}

function formatDay(iso: string): string {
  return dayLabel.format(new Date(`${iso}T12:00:00Z`));
}

function comparisonLabel(current: number, previous: number | null, period: number): string {
  if (previous === null) return 'Intero periodo disponibile';
  if (previous === 0) {
    return current === 0
      ? `Nessuna scansione nei ${period} giorni precedenti`
      : `Prime scansioni rispetto ai ${period} giorni precedenti`;
  }
  const difference = Math.round(((current - previous) / previous) * 100);
  if (difference === 0) return `Come i ${period} giorni precedenti`;
  return `${Math.abs(difference)}% ${difference > 0 ? 'in piu' : 'in meno'} rispetto al periodo precedente`;
}

function niceMaximum(value: number): number {
  if (value <= 4) return Math.max(1, value);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / magnitude) * magnitude;
}

function Timeline({
  timeline,
  periodDays,
}: {
  timeline: Array<{ day: string; scans: number }>;
  periodDays: number;
}) {
  const width = 960;
  const height = 280;
  const padding = { top: 22, right: 18, bottom: 38, left: 46 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const max = niceMaximum(Math.max(0, ...timeline.map((day) => day.scans)));
  const x = (index: number) =>
    padding.left + (timeline.length === 1 ? 0 : (index / (timeline.length - 1)) * plotWidth);
  const y = (value: number) => padding.top + plotHeight - (value / max) * plotHeight;
  const points = timeline.map((day, index) => `${x(index)},${y(day.scans)}`).join(' ');
  const areaPath = `M ${x(0)} ${padding.top + plotHeight} L ${points.replaceAll(',', ' ')} L ${x(
    timeline.length - 1,
  )} ${padding.top + plotHeight} Z`;
  const labelIndexes = Array.from(
    new Set([0, Math.floor((timeline.length - 1) / 2), timeline.length - 1]),
  );

  return (
    <div className="analytics-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="analytics-chart"
        role="img"
        aria-label={`Scansioni giornaliere negli ultimi ${periodDays} giorni`}
      >
        <defs>
          <linearGradient id="stats-area-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.015" />
          </linearGradient>
        </defs>
        {[0, 1, 2].map((step) => {
          const value = Math.round(max - (step / 2) * max);
          const position = y(value);
          return (
            <g key={step}>
              <line
                x1={padding.left}
                y1={position}
                x2={width - padding.right}
                y2={position}
                className="analytics-chart-grid"
              />
              <text x={padding.left - 12} y={position + 4} textAnchor="end">
                {value}
              </text>
            </g>
          );
        })}
        <path d={areaPath} fill="url(#stats-area-fill)" />
        <polyline points={points} className="analytics-chart-line" />
        {timeline.map((day, index) =>
          day.scans > 0 ? (
            <circle
              key={day.day}
              cx={x(index)}
              cy={y(day.scans)}
              r={periodDays === 90 ? 3 : 4.5}
              className="analytics-chart-point"
            >
              <title>{`${formatDay(day.day)}: ${day.scans} scansioni`}</title>
            </circle>
          ) : null,
        )}
        {labelIndexes.map((index) => (
          <text
            key={timeline[index]!.day}
            x={x(index)}
            y={height - 10}
            textAnchor={index === 0 ? 'start' : index === timeline.length - 1 ? 'end' : 'middle'}
          >
            {index === timeline.length - 1 ? 'oggi' : formatDay(timeline[index]!.day)}
          </text>
        ))}
      </svg>
    </div>
  );
}

function RankedRows({
  rows,
  total,
  labels,
  tone,
}: {
  rows: Array<{ key: string; scans: number }>;
  total: number;
  labels?: Record<string, string>;
  tone: 'accent' | 'ink' | 'safe';
}) {
  if (rows.length === 0) {
    return <p className="analytics-empty-copy">I dati compariranno dopo le prime scansioni.</p>;
  }

  return (
    <div className={`analytics-ranked analytics-ranked-${tone}`}>
      {rows.map((row) => {
        const percentage = total === 0 ? 0 : Math.round((row.scans / total) * 100);
        return (
          <div className="analytics-ranked-row" key={row.key}>
            <div className="analytics-ranked-head">
              <span>{labels?.[row.key] ?? row.key}</span>
              <span className="num">
                {numberLabel.format(row.scans)} <small>{percentage}%</small>
              </span>
            </div>
            <span className="analytics-ranked-track" aria-hidden="true">
              <span style={{ width: `${percentage}%` }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ periodo?: string }>;
}) {
  const session = await requireSession();
  const workspace = await getOwnWorkspace(session.user.id);
  const { id } = await params;
  const query = await searchParams;
  const entitlements = entitlementsFor(workspace.planCode);
  const availablePeriods = PERIODS.filter((period) => period <= entitlements.analyticsMaxDays);
  const periodDays = selectedPeriod(query.periodo, entitlements.analyticsMaxDays);
  const ctx = { db: getDb(), actorUserId: session.user.id };

  const detail = await getSmartLinkDetail(ctx, { workspaceId: workspace.id, smartLinkId: id });
  if (!detail.ok) notFound();
  const stats = await getLinkStats(ctx, {
    workspaceId: workspace.id,
    smartLinkId: id,
    days: periodDays,
  });
  if (!stats.ok) notFound();

  const link = detail.value;
  const data = stats.value;
  const shortUrl = `https://${link.hostname}/${link.slug}`;
  const averagePerDay = data.totalScans / periodDays;
  const peakDay = data.timeline.reduce((peak, day) => (day.scans > peak.scans ? day : peak));
  const hasScans = data.totalScans > 0;

  return (
    <>
      <header className="shell topbar app-topbar">
        <Link href="/dashboard" className="wordmark">
          <BrandLogo compact />
        </Link>
        <nav>
          <Link href={`/links/${link.id}`}>Gestisci link</Link>
          <Link href="/dashboard">I miei link</Link>
          <Link href="/links/new">Nuovo</Link>
        </nav>
      </header>

      <main className="shell stats-workspace">
        <header className="link-workspace-header">
          <div>
            <Link href="/dashboard" className="workspace-back">
              I miei link
            </Link>
            <div className="workspace-title-row">
              <h1>{link.title}</h1>
              <span className={`tag tag-${link.status}`}>{STATUS_LABELS[link.status]}</span>
            </div>
            <a className="workspace-short-url num" href={shortUrl} target="_blank" rel="noreferrer">
              {shortUrl}
            </a>
          </div>
          <div className="workspace-header-actions">
            <a className="btn btn-ghost" href={`/links/${link.id}/stats/csv?periodo=${periodDays}`}>
              Esporta CSV
            </a>
            <Link className="btn btn-ghost" href={`/links/${link.id}`}>
              Gestisci link
            </Link>
            <a className="btn" href={shortUrl} target="_blank" rel="noreferrer">
              Apri il link
            </a>
          </div>
        </header>

        <section className="analytics-toolbar" aria-labelledby="stats-heading">
          <div>
            <p className="eyebrow">Analisi delle scansioni</p>
            <h2 id="stats-heading">Statistiche</h2>
            <p>Fuso Europe/Rome. I dati si aggiornano con ogni scansione valida.</p>
          </div>
          <nav className="period-switcher" aria-label="Periodo delle statistiche">
            {availablePeriods.map((period) => (
              <Link
                key={period}
                href={`/links/${link.id}/stats?periodo=${period}`}
                aria-current={periodDays === period ? 'page' : undefined}
              >
                {period} giorni
              </Link>
            ))}
          </nav>
        </section>

        <section className="analytics-kpis" aria-label="Riepilogo del periodo">
          <article className="analytics-kpi analytics-kpi-primary">
            <span className="analytics-kpi-label">Scansioni</span>
            <strong className="num">{numberLabel.format(data.totalScans)}</strong>
            <p>{comparisonLabel(data.totalScans, data.previousTotalScans, periodDays)}</p>
          </article>
          <article className="analytics-kpi">
            <span className="analytics-kpi-label">Visitatori stimati</span>
            <strong className="num">{numberLabel.format(data.estimatedUniqueVisitors)}</strong>
            <p>Stima giornaliera senza cookie</p>
          </article>
          <article className="analytics-kpi">
            <span className="analytics-kpi-label">Oggi</span>
            <strong className="num">{numberLabel.format(data.todayScans)}</strong>
            <p>Dalla mezzanotte a Roma</p>
          </article>
          <article className="analytics-kpi">
            <span className="analytics-kpi-label">Media giornaliera</span>
            <strong className="num">{decimalLabel.format(averagePerDay)}</strong>
            <p>Scansioni al giorno nel periodo</p>
          </article>
        </section>

        <section className="analytics-panel analytics-trend-panel">
          <header className="analytics-panel-head">
            <div>
              <p className="eyebrow">Ultimi {periodDays} giorni</p>
              <h2>Andamento giornaliero</h2>
            </div>
            {hasScans && (
              <p className="analytics-peak">
                Picco: <strong>{numberLabel.format(peakDay.scans)}</strong> il{' '}
                {formatDay(peakDay.day)}
              </p>
            )}
          </header>

          {hasScans ? (
            <>
              <Timeline timeline={data.timeline} periodDays={periodDays} />
              <details className="analytics-table-toggle">
                <summary>Vedi i dati come tabella</summary>
                <div className="analytics-table-scroll">
                  <table className="data-table num">
                    <thead>
                      <tr>
                        <th>Giorno</th>
                        <th>Scansioni</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.timeline
                        .filter((day) => day.scans > 0)
                        .map((day) => (
                          <tr key={day.day}>
                            <td>{formatDay(day.day)}</td>
                            <td>{numberLabel.format(day.scans)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : (
            <div className="analytics-empty-state">
              <span aria-hidden="true">0</span>
              <div>
                <h3>Nessuna scansione nel periodo</h3>
                <p>
                  Le scansioni valide appariranno qui con data, origine e dispositivo.{' '}
                  <Link href={'/links/' + link.id}>
                    {link.status === 'published'
                      ? 'Controlla la destinazione del QR'
                      : 'Controlla lo stato e la pubblicazione'}
                  </Link>
                  .
                </p>
              </div>
            </div>
          )}
        </section>

        {entitlements.analyticsBreakdowns ? (
          <section className="analytics-breakdowns" aria-labelledby="breakdowns-heading">
            <header className="analytics-section-head">
              <div>
                <p className="eyebrow">Distribuzione</p>
                <h2 id="breakdowns-heading">Dettaglio delle scansioni</h2>
              </div>
              <p>Ogni barra mostra la quota sul totale selezionato.</p>
            </header>
            <div className="analytics-breakdown-grid">
              <article className="analytics-panel analytics-breakdown-main">
                <header className="analytics-panel-head">
                  <div>
                    <h3>Destinazioni servite</h3>
                    <p>La pagina aperta dopo la scansione.</p>
                  </div>
                </header>
                <RankedRows rows={data.byDestination} total={data.totalScans} tone="accent" />
              </article>
              <article className="analytics-panel">
                <header className="analytics-panel-head">
                  <div>
                    <h3>Origine</h3>
                    <p>QR o apertura diretta del link.</p>
                  </div>
                </header>
                <RankedRows
                  rows={data.bySource}
                  total={data.totalScans}
                  labels={SOURCE_LABELS}
                  tone="ink"
                />
              </article>
              <article className="analytics-panel">
                <header className="analytics-panel-head">
                  <div>
                    <h3>Dispositivi</h3>
                    <p>Famiglia del dispositivo rilevata.</p>
                  </div>
                </header>
                <RankedRows
                  rows={data.byDevice}
                  total={data.totalScans}
                  labels={DEVICE_LABELS}
                  tone="safe"
                />
              </article>
            </div>
          </section>
        ) : (
          <section className="analytics-panel feature-lock">
            <div>
              <p className="eyebrow">Incluso</p>
              <h2>Dettaglio delle scansioni</h2>
              <p>Destinazioni, origine, dispositivi e storico a 90 giorni sono inclusi.</p>
            </div>
            <Link href="/gratuito" className="btn btn-ghost">
              Funzioni e limiti
            </Link>
          </section>
        )}

        <aside className="analytics-privacy" aria-labelledby="privacy-heading">
          <div className="analytics-privacy-mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <h2 id="privacy-heading">Conteggio rispettoso della privacy</h2>
            <p>
              I bot sono esclusi. PuntaQui non usa cookie di tracciamento e non conserva indirizzi
              IP. I visitatori sono stimati con un identificatore anonimo che cambia ogni giorno.
            </p>
          </div>
          <dl>
            <div>
              <dt>Conservazione</dt>
              <dd>90 giorni</dd>
            </div>
            <div>
              <dt>Fuso orario</dt>
              <dd>Europe/Rome</dd>
            </div>
          </dl>
        </aside>
      </main>
    </>
  );
}
