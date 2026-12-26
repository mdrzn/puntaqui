import { FormActivity } from '@/components/action-feedback';
import { WorkspaceBar, WorkspaceHeader, SECTIONS, type SectionId } from './workspace-header';
import { WorkspaceDialog } from './workspace-controls';
import { Overview } from './overview';
import { previewUrl } from './preview-url';
import { AccountFooter } from '@/components/site';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Temporal } from '@js-temporal/polyfill';
import { entitlementsFor } from '@puntaqui/billing';
import { getQrDesign, getSmartLinkDetail } from '@puntaqui/db';
import {
  createLinkAction,
  addDestinationAction,
  linkStateAction,
  setDefaultDestinationAction,
  updateDestinationSettingsAction,
  updateDestinationUrlAction,
  updateLinkSettingsAction,
} from '@/app/actions';
import { getOwnWorkspace, requireSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { hasQrLogo } from '@/lib/qr-logo';
import { computeLiveState } from '@/lib/resolution';
import { QrDesigner } from './qr-designer';
import { toEditorRules } from './editor-rules';
import { ScheduleEditor } from './schedule-editor';

export const dynamic = 'force-dynamic';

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
  const design = { ...qrDesign.value, frameText: qrDesign.value.frameText ?? '' };
  const editorRules = toEditorRules(link.rules, link.timezone);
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
  return (
    <>
      <WorkspaceBar />
      <main className="shell manage-area link-workspace">
        <WorkspaceHeader
          link={link}
          section={activeSection}
          live={liveLink}
          ruleCount={editorRules.length}
        >
          {activeSection === 'panoramica' && (
            <WorkspaceDialog title="Duplica QR" icon="copy" action="Duplica QR">
              <p>
                La nuova bozza conserva destinazioni, orari e aspetto. Le statistiche ripartono da
                zero.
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
                <button className="btn btn-accent">Crea copia</button>
              </form>
            </WorkspaceDialog>
          )}
          {liveLink || link.status === 'archived' ? null : !workspace.emailVerifiedAt ? (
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
        </WorkspaceHeader>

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
        {query.errore !== undefined && (
          <p className="notice" role="alert">
            {ERROR_MESSAGES[query.errore] ?? 'Operazione non riuscita.'}
          </p>
        )}

        {activeSection === 'panoramica' && (
          <Overview
            link={link}
            live={live}
            canOverride={entitlements.manualOverrides}
            previewUrl={previewUrl(link.id, design)}
          />
        )}

        {activeSection === 'destinazioni' && (
          <section className="workspace-section" aria-labelledby="destinations-heading">
            <div className="section-heading">
              <div>
                <h2 id="destinations-heading">
                  {safeDestinations === 1
                    ? '1 destinazione pronta'
                    : safeDestinations + ' destinazioni pronte'}{' '}
                  su {link.destinations.length}
                </h2>
              </div>
              {link.destinations.length < entitlements.maxDestinationsPerLink ? (
                <details className="add-destination">
                  <summary className="btn btn-accent">Aggiungi destinazione</summary>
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
              {link.destinations.map((destination) => (
                <details
                  className="destination-item"
                  key={destination.id}
                  data-destination-id={destination.id}
                  open={link.destinations.length === 1}
                >
                  <summary>
                    <span className="destination-summary-main">
                      <strong>{destination.label}</strong>
                      <small className="num">{destination.currentUrl ?? 'Nessun URL'}</small>
                    </span>
                    <span className="destination-flags">
                      <span
                        className={`safety-chip safety-${safetyTone(destination.safetyStatus)}`}
                      >
                        {SAFETY_LABELS[destination.safetyStatus ?? 'pending'] ?? 'In verifica'}
                      </span>
                      {link.defaultDestinationId === destination.id && (
                        <span className="status-chip">Predefinita</span>
                      )}
                      {!destination.enabled && (
                        <span className="status-chip status-chip-muted">Disattivata</span>
                      )}
                    </span>
                    <span className="destination-expand" aria-hidden="true" />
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
                <h2 id="schedule-heading" className="visually-hidden">
                  Programmazione
                </h2>
                <p>
                  Fuori orario il QR apre{' '}
                  <strong>{defaultDestination?.label ?? 'la pagina predefinita'}</strong>.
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
                initialRules={editorRules}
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
            <h2 className="visually-hidden" id="qr-heading">
              QR e stampa
            </h2>
            <QrDesigner
              smartLinkId={link.id}
              shortUrl={`${shortUrl}?src=qr`}
              customizationAllowed={entitlements.customQrDesign}
              initialHasLogo={qrHasLogo}
              initialDesign={design}
            />
          </section>
        )}

        {activeSection === 'impostazioni' && (
          <section className="workspace-section" aria-labelledby="settings-heading">
            <h2 className="visually-hidden" id="settings-heading">
              Impostazioni link
            </h2>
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
                  <button type="submit" className="btn btn-accent">
                    Salva impostazioni
                  </button>
                </form>
              </article>
              <article className="workspace-card">
                <h3>Pubblicazione</h3>
                <p>
                  {link.status === 'published'
                    ? 'Puoi interrompere le scansioni e riattivarle in seguito.'
                    : link.status === 'archived'
                      ? 'Il link è archiviato.'
                      : link.status === 'paused'
                        ? 'Le scansioni sono in pausa.'
                        : 'Pubblica il link per abilitare le scansioni.'}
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
                    <button type="submit" name="intent" value="pause" className="btn btn-ghost">
                      Metti in pausa
                    </button>
                  )}
                  {link.status === 'paused' && (
                    <button type="submit" name="intent" value="resume" className="btn">
                      Riattiva
                    </button>
                  )}
                </form>
              </article>
              {link.status !== 'archived' && (
                <article className="workspace-card danger-card">
                  <div>
                    <h3>Archivia link</h3>
                    <p>Il link smette di funzionare e scompare dai tuoi link.</p>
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
