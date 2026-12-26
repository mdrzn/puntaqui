import type { SmartLinkDetail } from '@puntaqui/db';
import Link from 'next/link';
import { clearOverrideAction, setOverrideAction } from '@/app/actions';
import { Icon } from '@/components/icons';
import { FormActivity } from '@/components/action-feedback';
import { formatInstant, type LiveState } from '@/lib/resolution';
import { WorkspaceDialog, RefreshAt } from './workspace-controls';

function TemporaryChange({ link }: { link: SmartLinkDetail }) {
  const override = link.manualOverride;
  if (override) {
    const target = link.destinations.find((d) => d.id === override.destinationId);
    return (
      <form className="temporary-active" action={clearOverrideAction}>
        <FormActivity label="Ripristino…" />
        <input type="hidden" name="smartLinkId" value={link.id} />
        <input type="hidden" name="returnSection" value="panoramica" />
        <span>
          Hai scelto <strong>{target?.label ?? 'questa destinazione'}</strong>{' '}
          {override.endsAt !== null
            ? `fino a ${formatInstant(override.endsAt.toISOString(), link.timezone)}.`
            : override.mode === 'until_next_rule'
              ? 'fino al prossimo cambio.'
              : 'fino alla disattivazione.'}
        </span>
        <button type="submit">Ripristina gli orari</button>
      </form>
    );
  }
  const eligible = link.destinations.filter((d) => d.enabled && d.safetyStatus === 'safe');
  if (!eligible.length) return null;
  return (
    <WorkspaceDialog title="Cambio temporaneo" action="Cambia pagina" icon="clock">
      <p>Scegli cosa aprirà il QR. Al termine riprenderà la programmazione abituale.</p>
      <form action={setOverrideAction}>
        <FormActivity label="Cambio destinazione…" />
        <input type="hidden" name="smartLinkId" value={link.id} />
        <input type="hidden" name="returnSection" value="panoramica" />
        <label className="field">
          <span>Destinazione</span>
          <select name="destinationId" defaultValue="" required>
            <option value="" disabled>
              Scegli una destinazione
            </option>
            {eligible.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Durata</span>
          <select name="duration" defaultValue="1">
            <option value="1">Per 1 ora</option>
            <option value="4">Per 4 ore</option>
            <option value="24">Per 24 ore</option>
            {link.rules.length > 0 && <option value="next_rule">Fino alla prossima regola</option>}
            <option value="manual">Finché non ripristino gli orari</option>
          </select>
        </label>
        <button type="submit" className="btn btn-accent">
          Applica il cambio
        </button>
      </form>
    </WorkspaceDialog>
  );
}

export function Overview({
  link,
  live,
  canOverride,
  previewUrl,
}: {
  link: SmartLinkDetail;
  live: LiveState;
  canOverride: boolean;
  previewUrl: string;
}) {
  const base = `/links/${link.id}`;
  const active = link.status === 'published' && live.kind === 'redirect';
  const fallback = link.destinations.find((d) => d.id === link.defaultDestinationId);
  const ready = link.destinations.filter((d) => d.enabled && d.safetyStatus === 'safe').length;
  const next = live.next[0];
  const override = link.manualOverride;
  const draft = link.status === 'draft' && fallback;
  const heading = active
    ? live.activeLabel
    : draft
      ? fallback.label
      : link.status === 'published'
        ? 'QR non disponibile'
        : link.status === 'draft'
          ? 'QR in bozza'
          : link.status === 'paused'
            ? 'QR in pausa'
            : 'QR archiviato';
  return (
    <section className="workspace-section route-overview" aria-labelledby="overview-heading">
      <div className="route-info">
        {active && next && <RefreshAt when={next.at} />}
        <div className="route-current">
          <div className="route-name">
            <h2 id="overview-heading">
              {active
                ? 'Destinazione attuale'
                : draft
                  ? 'Destinazione predefinita'
                  : 'Stato del QR'}
            </h2>
            <strong>{heading}</strong>
          </div>
          {canOverride &&
            link.status === 'published' &&
            !override &&
            (ready > 0 ? (
              <TemporaryChange link={link} />
            ) : (
              <Link href={base + '?sezione=destinazioni'}>Gestisci destinazioni</Link>
            ))}
          {draft && fallback.currentUrl && (
            <span className="route-url">
              <span>{fallback.currentUrl}</span>
            </span>
          )}
          {active && live.activeUrl && (
            <a href={live.activeUrl} target="_blank" rel="noreferrer" className="route-url">
              <span>{live.activeUrl}</span>
              <Icon name="external" size={15} />
            </a>
          )}
          {override && canOverride && link.status !== 'archived' && <TemporaryChange link={link} />}
          {!override && active && (
            <p className="route-reason">
              <Icon name="clock" size={16} />
              <span>
                {live.reasonLabel === 'Programmazione settimanale'
                  ? 'Fascia settimanale'
                  : live.reasonLabel}
                {next && (
                  <>
                    {' '}
                    ·{' '}
                    <span className="until">
                      {next.whenLabel.startsWith('oggi alle ')
                        ? next.whenLabel.replace('oggi alle ', 'fino alle ')
                        : 'fino a ' + next.whenLabel}
                    </span>
                  </>
                )}
              </span>
            </p>
          )}
          {!active && link.status !== 'draft' && (
            <p className="route-reason">
              {link.status === 'published'
                ? live.reasonLabel
                : link.status === 'paused'
                  ? 'Riattiva il link per riprendere le scansioni.'
                  : 'Le scansioni sono disattivate.'}
            </p>
          )}
        </div>
        {active && (
          <div className="change-list">
            <div className="change-title">
              <h3>Prossimi cambi</h3>
              <Link href={base + '?sezione=programmazione'}>
                <Icon name="calendar" size={16} />
                {link.rules.length ? 'Modifica orari' : 'Imposta orari'}
              </Link>
            </div>
            {next ? (
              <ol>
                {live.next.map((t) => (
                  <li key={t.at}>
                    <time dateTime={t.at}>{t.whenLabel.replace(' alle ', ' · ')}</time>
                    <Icon name="arrow" size={16} />
                    <strong>{t.destinationLabel}</strong>
                  </li>
                ))}
              </ol>
            ) : (
              <p>
                {override
                  ? 'La modifica manuale ha la precedenza sugli orari.'
                  : 'Nessun cambio in programma.'}
              </p>
            )}
          </div>
        )}
        <div className="route-meta">
          <Link href={base + '?sezione=destinazioni'}>
            Predefinita <strong>{fallback?.label ?? 'Da scegliere'}</strong>
          </Link>
          <Link href={base + '?sezione=impostazioni'}>{link.timezone}</Link>
        </div>
      </div>
      <aside className="saved-code" aria-label="QR salvato">
        <div className="code-paper">
          <Link href={base + '?sezione=qr'} title="Modifica aspetto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewUrl} alt="Anteprima del QR salvato" width={196} />
          </Link>
        </div>
        <div className="code-actions">
          <a className="btn btn-accent" href={`/api/qr/${link.id}/export?format=png&size=2048`}>
            <Icon name="download" size={18} />
            Scarica PNG
          </a>
          <a
            className="btn btn-ghost"
            aria-label="Scarica SVG"
            href={`/api/qr/${link.id}/export?format=svg`}
          >
            SVG
          </a>
        </div>
        <Link className="edit-code" href={base + '?sezione=qr'}>
          <Icon name="pen" size={16} />
          Modifica aspetto
        </Link>
      </aside>
    </section>
  );
}
