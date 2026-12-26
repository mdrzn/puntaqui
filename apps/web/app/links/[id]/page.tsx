import { FormActivity } from '@/components/action-feedback';
import { ThemeSwitch } from '@/components/theme-switch';
import { AccountFooter } from '@/components/site';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Temporal } from '@js-temporal/polyfill';
import { entitlementsFor } from '@puntaqui/billing';
import { getQrDesign, getSmartLinkDetail } from '@puntaqui/db';
import {
  createLinkAction,
  addDestinationAction,
  clearOverrideAction,
  linkStateAction,
  setDefaultDestinationAction,
  setOverrideAction,
  updateDestinationSettingsAction,
  updateDestinationUrlAction,
  updateLinkSettingsAction,
} from '@/app/actions';
import { BrandLogo } from '@/components/brand';
import { getOwnWorkspace, requireSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { hasQrLogo } from '@/lib/qr-logo';
import { computeLiveState, formatInstant } from '@/lib/resolution';
import { QrDesigner } from './qr-designer';
import { ScheduleEditor, type EditorRule } from './schedule-editor';

export const dynamic = 'force-dynamic';

const STATUS_LABELS: Record<string, string> = {
  draft: 'Bozza',
  published: 'Attivo',
  paused: 'In pausa',
  archived: 'Archiviato',
};

const SAFETY_LABELS: Record<string, string> = {
  pending: 'In verifica',
  safe: 'Verificata',
  unsafe: 'Bloccata',
  review_required: 'Da controllare',
  check_failed: 'Verifica non riuscita',
  stale: 'Verifica scaduta',
};

const ERROR_MESSAGES: Record<string, string> = {
  invalid_slug: 'Indirizzo breve non valido.',
  slug_taken: 'Indirizzo breve già in uso.',
  invalid_design: 'Controlla lo stile del codice prima di duplicarlo.',
  invalid_url: 'URL non valido: servono link http(s) pubblici.',
  invalid_schedule: 'Programmazione non valida: le fasce non devono sovrapporsi.',
  invalid_state: 'Operazione non consentita nello stato attuale.',
  invalid_input: 'Dati non validi, ricontrolla i campi.',
  feature_unavailable: 'Funzione non disponibile.',
  capacity_reached: 'Nuove destinazioni temporaneamente sospese. Riprova più tardi.',
  limit_reached: 'Hai raggiunto il limite di utilizzo del servizio.',
  not_found: 'Elemento non trovato.',
  limite: 'Troppe modifiche ravvicinate: attendi prima di riprovare.',
};

const COMMON_TIMEZONES = [
  'Europe/Rome',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'Asia/Tokyo',
] as const;

const SECTIONS = [
  { id: 'panoramica', label: 'Panoramica' },
  { id: 'destinazioni', label: 'Destinazioni' },
  { id: 'programmazione', label: 'Programmazione' },
  { id: 'qr', label: 'QR e stampa' },
  { id: 'impostazioni', label: 'Impostazioni' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

interface WeeklyConfiguration {
  intervals: Array<{ day: number; start: string; end: string }>;
}

interface DateRangeConfiguration {
  startsAt: string;
  endsAt: string;
}

function toEditorRules(
  rules: Array<{ destinationId: string; type: string; configuration: unknown }>,
  timezone: string,
): EditorRule[] {
  const editorRules: EditorRule[] = [];
  for (const rule of rules) {
    if (rule.type === 'weekly') {
      const configuration = rule.configuration as WeeklyConfiguration;
      const byWindow = new Map<string, number[]>();
      for (const interval of configuration.intervals) {
        const key = `${interval.start}|${interval.end}`;
        byWindow.set(key, [...(byWindow.get(key) ?? []), interval.day]);
      }
      for (const [window, days] of byWindow) {
        const [start = '', end = ''] = window.split('|');
        editorRules.push({
          type: 'weekly',
          destinationId: rule.destinationId,
          days: days.sort((a, b) => a - b),
          start,
          end,
          startsAtLocal: '',
          endsAtLocal: '',
        });
      }
    } else if (rule.type === 'date_range') {
      const configuration = rule.configuration as DateRangeConfiguration;
      const toLocal = (iso: string) =>
        Temporal.Instant.from(new Date(iso).toISOString())
          .toZonedDateTimeISO(timezone)
          .toPlainDateTime()
          .toString({ smallestUnit: 'minute' });
      editorRules.push({
        type: 'date_range',
        destinationId: rule.destinationId,
        days: [],
        start: '',
        end: '',
        startsAtLocal: toLocal(configuration.startsAt),
        endsAtLocal: toLocal(configuration.endsAt),
      });
    }
  }
  return editorRules;
}

function selectedSection(value: string | undefined): SectionId {
  return SECTIONS.some((section) => section.id === value) ? (value as SectionId) : 'panoramica';
}

function ReturnSection({ value }: { value: SectionId }) {
  return <input type="hidden" name="returnSection" value={value} />;
}

function safetyTone(status: string | null): string {
  if (status === 'safe') return 'safe';
  if (status === 'pending') return 'pending';
  return 'blocked';
}

export default async function LinkDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ errore?: string; sezione?: string }>;
}) {
  const session = await requireSession();
  const workspace = await getOwnWorkspace(session.user.id);
  const { id } = await params;
  const query = await searchParams;
  const activeSection = selectedSection(query.sezione);

  const detail = await getSmartLinkDetail(
    { db: getDb(), actorUserId: session.user.id },
    { workspaceId: workspace.id, smartLinkId: id },
  );
  if (!detail.ok) notFound();
  const link = detail.value;
  const entitlements = entitlementsFor(workspace.planCode);
  const qrDesign = await getQrDesign(
    { db: getDb(), actorUserId: session.user.id },
    { workspaceId: workspace.id, smartLinkId: id },
  );
  if (!qrDesign.ok) notFound();

  const qrHasLogo = await hasQrLogo(id);
  const live = computeLiveState(link.compiledConfig, link.timezone);
  const shortUrl = `https://${link.hostname}/${link.slug}`;
  const overrideDestination =
    link.manualOverride === null
      ? undefined
      : link.destinations.find(
          (destination) => destination.id === link.manualOverride?.destinationId,
        );
  const safeDestinations = link.destinations.filter(
    (destination) => destination.enabled && destination.safetyStatus === 'safe',
  ).length;
  const defaultDestination = link.destinations.find(
    (destination) => destination.id === link.defaultDestinationId,
  );
  const routingBlocked = link.status === 'published' && live.kind !== 'redirect';
  const liveLink = link.status === 'published' && live.kind === 'redirect';
  const requiredIds = new Set([
    link.defaultDestinationId,
    link.manualOverride?.destinationId,
    ...link.rules.map((rule) => rule.destinationId),
  ]);
  const unchecked = link.destinations.filter(
    (d) => d.enabled && requiredIds.has(d.id) && d.safetyStatus !== 'safe',
  );
  const routingTitle =
    live.kind === 'redirect'
      ? 'Redirect attivo'
      : routingBlocked
        ? 'Redirect non disponibile'
        : link.status === 'draft'
          ? 'Link ancora in bozza'
          : link.status === 'paused'
            ? 'Link in pausa'
            : 'Link non operativo';

  return (
    <>
      <header className="shell topbar app-topbar">
        <Link href="/dashboard" className="wordmark">
          <BrandLogo compact />
        </Link>
        <nav>
          <ThemeSwitch />
          <Link href={`/links/${id}/stats`}>Statistiche</Link>
          <Link href="/dashboard">I miei link</Link>
          <Link href="/links/new">Nuovo</Link>
        </nav>
      </header>

      <main className="shell link-workspace">
        <header className="link-workspace-header">
          <div>
            <div className="workspace-title-row">
              <h1>{link.title}</h1>
              <span className={`tag tag-${link.status}`}>{STATUS_LABELS[link.status]}</span>
            </div>
            {liveLink ? (
              <a
                className="workspace-short-url num"
                href={shortUrl}
                target="_blank"
                rel="noreferrer"
              >
                {shortUrl}
              </a>
            ) : (
              <span className="workspace-short-url num">{shortUrl}</span>
            )}
          </div>
          <div className="workspace-header-actions">
            {liveLink ? (
              <>
                <a className="btn btn-ghost" href={shortUrl} target="_blank" rel="noreferrer">
                  Apri il link
                </a>
                {activeSection !== 'qr' && (
                  <Link className="btn btn-accent" href={'/links/' + id + '?sezione=qr'}>
                    Scarica il QR
                  </Link>
                )}
              </>
            ) : link.status === 'archived' ? null : !workspace.emailVerifiedAt ? (
              <Link className="btn btn-accent" href="/verifica-email">
                Verifica la tua email
              </Link>
            ) : unchecked.length > 0 || routingBlocked ? (
              <Link className="btn btn-accent" href={'/links/' + id + '?sezione=destinazioni'}>
                Controlla le destinazioni
              </Link>
            ) : activeSection !== 'impostazioni' ? (
              <form action={linkStateAction}>
                <FormActivity label="Aggiornamento…" />
                <input type="hidden" name="smartLinkId" value={link.id} />
                <ReturnSection value={activeSection} />
                <button
                  type="submit"
                  className="btn btn-accent"
                  name="intent"
                  value={link.status === 'paused' ? 'resume' : 'publish'}
                >
                  {link.status === 'paused' ? 'Riattiva' : 'Pubblica'}
                </button>
              </form>
            ) : null}
          </div>
        </header>

        {link.status === 'draft' && activeSection === 'panoramica' && (
          <div className="notice" role="status">
            {!workspace.emailVerifiedAt
              ? 'Conferma il tuo indirizzo email prima di pubblicare.'
              : unchecked.length
                ? unchecked.every((d) => d.safetyStatus === 'pending')
                  ? 'Stiamo controllando i link. Aggiorna lo stato tra poco per vedere se puoi pubblicare.'
                  : 'Controlla le destinazioni segnalate prima di pubblicare.'
                : 'Il QR è pronto per la pubblicazione. Pubblica il link e provalo prima della stampa.'}
            {unchecked.length > 0 && (
              <>
                {' '}
                <a href={'/links/' + id}>Aggiorna stato</a>
              </>
            )}
          </div>
        )}
        <nav className="workspace-tabs" aria-label="Gestione Smart Link">
          {SECTIONS.map((section) => (
            <Link
              key={section.id}
              href={`/links/${id}?sezione=${section.id}`}
              aria-current={activeSection === section.id ? 'page' : undefined}
            >
              {section.label}
              {section.id === 'destinazioni' && <span>{link.destinations.length}</span>}
              {section.id === 'programmazione' && (
                <span>{toEditorRules(link.rules, link.timezone).length}</span>
              )}
            </Link>
          ))}
        </nav>

        {query.errore !== undefined && (
          <p className="notice" role="alert">
            {ERROR_MESSAGES[query.errore] ?? 'Operazione non riuscita.'}
          </p>
        )}

        {activeSection === 'panoramica' && (
          <section className="workspace-section" aria-labelledby="overview-heading">
            <div className="section-heading">
              <div>
                <h2 id="overview-heading">Panoramica</h2>
              </div>
              <span
                className={`routing-state routing-state-${routingBlocked ? 'blocked' : live.kind}`}
              >
                {routingTitle}
              </span>
            </div>

            <details className="workspace-card">
              <summary>Duplica QR</summary>
              <p>
                Copia destinazioni, regole e grafica in una nuova bozza. Statistiche e modifiche
                temporanee restano sul link originale.
              </p>
              <form action={createLinkAction}>
                <FormActivity label="Creo il link…" />
                <input type="hidden" name="duplicate" value={link.id} />
                <label className="field">
                  Nuovo indirizzo breve
                  <input
                    name="slug"
                    required
                    maxLength={64}
                    pattern="[a-z0-9-]+"
                    defaultValue={link.slug.slice(0, 57) + '-copia'}
                  />
                </label>
                <button className="btn">Crea copia</button>
              </form>
            </details>
            <div className="overview-grid">
              <article className={`current-route-card ${routingBlocked ? 'is-blocked' : ''}`}>
                <p className="hint">
                  {liveLink ? 'Destinazione attuale' : 'Destinazione prevista'}
                </p>
                <h3>{live.activeLabel ?? live.reasonLabel}</h3>
                {live.activeUrl !== null && (
                  <p className="current-route-url num">{live.activeUrl}</p>
                )}
                <p>{live.reasonLabel}</p>
                {live.next.length > 0 && (
                  <div className="route-next">
                    <strong>Prossimi cambi</strong>
                    <ul>
                      {live.next.map((transition) => (
                        <li key={transition.at}>
                          <span>{transition.whenLabel}</span>
                          <b>{transition.destinationLabel}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>

              <div className="overview-facts">
                <Link href={`/links/${id}?sezione=destinazioni`}>
                  <span>Destinazioni utilizzabili</span>
                  <strong>
                    {safeDestinations} su {link.destinations.length}
                  </strong>
                  <small>Predefinita: {defaultDestination?.label ?? 'da scegliere'}</small>
                </Link>
                <Link href={`/links/${id}?sezione=programmazione`}>
                  <span>Regole programmate</span>
                  <strong>{toEditorRules(link.rules, link.timezone).length}</strong>
                  <small>Fuso orario: {link.timezone}</small>
                </Link>
                <Link href={`/links/${id}?sezione=qr`}>
                  <span>QR stampato</span>
                  <strong>{liveLink ? 'Pronto da provare' : 'Link non attivo'}</strong>
                  <small>Codifica l&apos;URL PuntaQui, non la destinazione</small>
                </Link>
              </div>
            </div>

            {entitlements.manualOverrides ? (
              <article className="workspace-card override-card">
                <div className="card-heading">
                  <div>
                    <h2>Override manuale</h2>
                  </div>
                  {link.manualOverride !== null && (
                    <span className="status-chip status-chip-warn">Attivo</span>
                  )}
                </div>
                {link.manualOverride !== null ? (
                  <div className="override-active">
                    <p>
                      La destinazione è forzata su{' '}
                      <strong>{overrideDestination?.label ?? 'destinazione'}</strong>{' '}
                      {link.manualOverride.endsAt !== null
                        ? `fino a ${formatInstant(link.manualOverride.endsAt.toISOString(), link.timezone)}.`
                        : link.manualOverride.mode === 'until_next_rule'
                          ? 'fino alla prossima regola programmata.'
                          : 'finché non la disattivi.'}
                    </p>
                    <form action={clearOverrideAction}>
                      <FormActivity />
                      <input type="hidden" name="smartLinkId" value={link.id} />
                      <ReturnSection value="panoramica" />
                      <button type="submit" className="btn btn-ghost">
                        Disattiva override
                      </button>
                    </form>
                  </div>
                ) : (
                  <form action={setOverrideAction} className="override-form">
                    <FormActivity />
                    <input type="hidden" name="smartLinkId" value={link.id} />
                    <ReturnSection value="panoramica" />
                    <label className="field">
                      <span>Forza destinazione</span>
                      <select name="destinationId" required>
                        {link.destinations.map((destination) => (
                          <option key={destination.id} value={destination.id}>
                            {destination.label}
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
                        <option value="next_rule">Fino alla prossima regola</option>
                        <option value="manual">Finché non lo disattivo</option>
                      </select>
                    </label>
                    <button type="submit" className="btn">
                      Attiva override
                    </button>
                  </form>
                )}
              </article>
            ) : (
              <article className="workspace-card feature-lock">
                <div>
                  <p className="eyebrow">Incluso</p>
                  <h2>Override manuale</h2>
                  <p>Forza subito una destinazione e scegli quando tornare alle regole normali.</p>
                </div>
                <Link href="/gratuito" className="btn btn-ghost">
                  Funzioni e limiti
                </Link>
              </article>
            )}
          </section>
        )}

        {activeSection === 'destinazioni' && (
          <section className="workspace-section" aria-labelledby="destinations-heading">
            <div className="section-heading">
              <div>
                <h2 id="destinations-heading">Destinazioni</h2>
                <p>
                  Configura gli indirizzi disponibili. Solo quelli attivi e verificati possono
                  ricevere visite.
                </p>
              </div>
              {link.destinations.length < entitlements.maxDestinationsPerLink ? (
                <details className="add-destination">
                  <summary className="btn">Aggiungi destinazione</summary>
                  <form action={addDestinationAction}>
                    <FormActivity />
                    <input type="hidden" name="smartLinkId" value={link.id} />
                    <ReturnSection value="destinazioni" />
                    <label className="field">
                      <span>Etichetta</span>
                      <input type="text" name="label" placeholder="Menu cena" required />
                    </label>
                    <label className="field">
                      <span>URL</span>
                      <input type="url" name="url" placeholder="https://esempio.it/menu" required />
                    </label>
                    <button type="submit" className="btn">
                      Aggiungi
                    </button>
                  </form>
                </details>
              ) : (
                <Link href="/gratuito" className="btn btn-ghost">
                  Limite {entitlements.name}
                </Link>
              )}
            </div>

            <div className="destination-list">
              {link.destinations.map((destination, index) => (
                <details
                  className="destination-item"
                  key={destination.id}
                  data-destination-id={destination.id}
                  open={index === 0}
                >
                  <summary>
                    <span className="destination-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="destination-summary-main">
                      <strong>{destination.label}</strong>
                      <small className="num">{destination.currentUrl ?? 'Nessun URL'}</small>
                    </span>
                    <span className={`safety-chip safety-${safetyTone(destination.safetyStatus)}`}>
                      {SAFETY_LABELS[destination.safetyStatus ?? 'pending'] ?? 'In verifica'}
                    </span>
                    {link.defaultDestinationId === destination.id && (
                      <span className="status-chip">Predefinita</span>
                    )}
                    {!destination.enabled && (
                      <span className="status-chip status-chip-muted">Disattivata</span>
                    )}
                    <span className="destination-expand">Modifica</span>
                  </summary>
                  <div className="destination-editor">
                    <form
                      action={updateDestinationSettingsAction}
                      className="destination-settings-form"
                    >
                      <FormActivity />
                      <input type="hidden" name="smartLinkId" value={link.id} />
                      <input type="hidden" name="destinationId" value={destination.id} />
                      <ReturnSection value="destinazioni" />
                      <label className="field">
                        <span>Etichetta destinazione</span>
                        <input type="text" name="label" defaultValue={destination.label} required />
                      </label>
                      <label className="field">
                        <span>Stato destinazione</span>
                        <select
                          name="enabled"
                          defaultValue={destination.enabled ? 'true' : 'false'}
                        >
                          <option value="true">Attiva</option>
                          <option value="false">Disattivata</option>
                        </select>
                      </label>
                      <button type="submit" className="btn btn-ghost">
                        Salva destinazione
                      </button>
                    </form>
                    <form action={updateDestinationUrlAction} className="destination-url-form">
                      <FormActivity />
                      <input type="hidden" name="smartLinkId" value={link.id} />
                      <input type="hidden" name="destinationId" value={destination.id} />
                      <ReturnSection value="destinazioni" />
                      <label className="field">
                        <span>URL di destinazione</span>
                        <input
                          type="url"
                          name="url"
                          defaultValue={destination.currentUrl ?? ''}
                          required
                        />
                      </label>
                      <p>Un nuovo URL viene verificato prima di poter ricevere visite.</p>
                      <button type="submit" className="btn btn-ghost">
                        Aggiorna URL
                      </button>
                    </form>
                    {link.defaultDestinationId !== destination.id && destination.enabled && (
                      <form
                        action={setDefaultDestinationAction}
                        className="destination-default-form"
                      >
                        <FormActivity />
                        <input type="hidden" name="smartLinkId" value={link.id} />
                        <input type="hidden" name="destinationId" value={destination.id} />
                        <ReturnSection value="destinazioni" />
                        <p>Usata quando nessuna regola programmata corrisponde.</p>
                        <button type="submit" className="btn btn-ghost">
                          Rendi predefinita
                        </button>
                      </form>
                    )}
                  </div>
                </details>
              ))}
            </div>
          </section>
        )}

        {activeSection === 'programmazione' && (
          <section className="workspace-section" aria-labelledby="schedule-heading">
            <div className="section-heading">
              <div>
                <h2 id="schedule-heading">Programmazione</h2>
                <p>
                  Fuori dalle fasce viene usata la destinazione predefinita:{' '}
                  {defaultDestination?.label ?? 'nessuna'}.
                </p>
              </div>
              <span className="timezone-chip">{link.timezone}</span>
            </div>
            {entitlements.schedules ? (
              <ScheduleEditor
                smartLinkId={link.id}
                timezone={link.timezone}
                destinations={link.destinations.map((destination) => ({
                  id: destination.id,
                  label: destination.label,
                }))}
                config={link.compiledConfig}
                today={Temporal.Now.plainDateISO(link.timezone).toString()}
                initialRules={toEditorRules(link.rules, link.timezone)}
              />
            ) : (
              <div className="workspace-card feature-lock">
                <div>
                  <strong>Programmazione oraria</strong>
                  <p>Imposta destinazioni diverse per giorno, orario e periodi speciali.</p>
                </div>
                <Link href="/gratuito" className="btn btn-ghost">
                  Funzioni e limiti
                </Link>
              </div>
            )}
          </section>
        )}

        {activeSection === 'qr' && (
          <section className="workspace-section" aria-labelledby="qr-heading">
            <div className="section-heading">
              <div>
                <h2 id="qr-heading">QR e stampa</h2>
                <p>
                  Il codice punta sempre a {shortUrl}?src=qr. Le destinazioni possono cambiare senza
                  ristamparlo.
                </p>
              </div>
            </div>
            <QrDesigner
              smartLinkId={link.id}
              shortUrl={`${shortUrl}?src=qr`}
              customizationAllowed={entitlements.customQrDesign}
              initialHasLogo={qrHasLogo}
              initialDesign={{
                foreground: qrDesign.value.foreground,
                background: qrDesign.value.background,
                moduleShape: qrDesign.value.moduleShape,
                finderShape: qrDesign.value.finderShape,
                backgroundShape: qrDesign.value.backgroundShape,
                padding: qrDesign.value.padding,
                borderRadius: qrDesign.value.borderRadius,
                frameText: qrDesign.value.frameText ?? '',
              }}
            />
          </section>
        )}

        {activeSection === 'impostazioni' && (
          <section className="workspace-section" aria-labelledby="settings-heading">
            <div className="section-heading">
              <div>
                <h2 id="settings-heading">Impostazioni link</h2>
              </div>
            </div>
            <div className="settings-grid">
              <article className="workspace-card">
                <h3>Nome e fuso orario</h3>
                <form action={updateLinkSettingsAction} className="settings-form">
                  <FormActivity />
                  <input type="hidden" name="smartLinkId" value={link.id} />
                  <ReturnSection value="impostazioni" />
                  <label className="field">
                    <span>Titolo</span>
                    <input
                      type="text"
                      name="title"
                      defaultValue={link.title}
                      maxLength={200}
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Fuso orario</span>
                    <select name="timezone" defaultValue={link.timezone}>
                      {!COMMON_TIMEZONES.includes(
                        link.timezone as (typeof COMMON_TIMEZONES)[number],
                      ) && <option value={link.timezone}>{link.timezone}</option>}
                      {COMMON_TIMEZONES.map((timezone) => (
                        <option value={timezone} key={timezone}>
                          {timezone}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="btn">
                    Salva impostazioni
                  </button>
                </form>
              </article>
              <article className="workspace-card">
                <h3>Pubblicazione</h3>
                <p>
                  Stato attuale: <strong>{STATUS_LABELS[link.status]}</strong>.
                </p>
                <form action={linkStateAction} className="lifecycle-actions">
                  <FormActivity label="Aggiornamento…" />
                  <input type="hidden" name="smartLinkId" value={link.id} />
                  <ReturnSection value="impostazioni" />
                  {link.status === 'draft' && (
                    <button type="submit" name="intent" value="publish" className="btn">
                      Pubblica
                    </button>
                  )}
                  {link.status === 'published' && (
                    <button type="submit" name="intent" value="pause" className="btn">
                      Metti in pausa
                    </button>
                  )}
                  {link.status === 'paused' && (
                    <button type="submit" name="intent" value="resume" className="btn">
                      Riattiva
                    </button>
                  )}
                </form>
                {link.status === 'draft' && (
                  <p className="hint">Una bozza non risponde ai visitatori.</p>
                )}
              </article>
              {link.status !== 'archived' && (
                <article className="workspace-card danger-card">
                  <div>
                    <h3>Archivia link</h3>
                    <p>
                      Il redirect viene disattivato e il link scompare dall&apos;elenco operativo.
                    </p>
                  </div>
                  <form action={linkStateAction}>
                    <FormActivity label="Aggiornamento…" />
                    <input type="hidden" name="smartLinkId" value={link.id} />
                    <ReturnSection value="impostazioni" />
                    <button type="submit" name="intent" value="archive" className="btn btn-ghost">
                      Archivia
                    </button>
                  </form>
                </article>
              )}
            </div>
          </section>
        )}
      </main>
      <AccountFooter />
    </>
  );
}
