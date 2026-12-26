'use client';
import { FormActivity, useExportFeedback } from '@/components/action-feedback';
import { ScheduleExample } from './schedule-example';

import { staticFile, staticSvg, imageUrl, downloadBlob, QrColorError } from '@/lib/static-qr';
import { BulkQr } from './bulk-qr';
import { QrTicket } from './qr-ticket';
import Link from 'next/link';

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { validateSlug } from '@puntaqui/contracts';
import { createLinkAction } from '@/app/actions';
import { Icon } from '@/components/icons';
import {
  buildQrPayload,
  DESTINATION_OPTIONS,
  EMPTY_DESTINATION_FIELDS,
  QrDestinationControls,
  WifiOptions,
  type QrDestinationFields,
  type QrDestinationType,
} from '@/components/qr-destination-controls';
import {
  DEFAULT_QR_UI_DESIGN,
  QrDesignControls,
  type QrDesignState,
} from '@/components/qr-design-controls';

const DRAFT_STORAGE_KEY = 'puntaqui.qr-draft.v2';
const PLACEHOLDER_QR_PAYLOAD = 'Anteprima PuntaQui';

interface StoredDraft {
  title: string;
  slug: string;
  destinationUrl: string;
  destinationLabel: string;
  destinationType: QrDestinationType;
  destinationFields: QrDestinationFields;
  templateId: string;
  design: QrDesignState;
}

function readStoredDraft(): StoredDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw === null) return null;
    const value = JSON.parse(raw) as Partial<StoredDraft>;
    if (
      typeof value.title !== 'string' ||
      typeof value.slug !== 'string' ||
      typeof value.destinationUrl !== 'string' ||
      typeof value.destinationLabel !== 'string' ||
      typeof value.destinationType !== 'string' ||
      typeof value.destinationFields !== 'object' ||
      value.destinationFields === null ||
      typeof value.templateId !== 'string' ||
      typeof value.design !== 'object' ||
      value.design === null
    ) {
      return null;
    }
    return value as StoredDraft;
  } catch {
    return null;
  }
}

function suggestedSlug(value: string): string {
  try {
    const url = new URL(value);
    const pathCandidate = url.pathname
      .split('/')
      .filter(Boolean)
      .at(-1)
      ?.normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    if (pathCandidate !== undefined && validateSlug(pathCandidate).ok) return pathCandidate;
  } catch {
    // The destination field handles invalid URLs.
  }
  return `link-${Date.now().toString(36).slice(-6)}`;
}

function suggestedTitle(value: string): string {
  try {
    const hostname = new URL(value).hostname.replace(/^www\./, '');
    return `QR ${hostname}`.slice(0, 200);
  } catch {
    return 'Il mio QR';
  }
}

type SlugAvailability = 'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error';

export function CreateLinkWorkspace({
  host,
  authenticated,
  customizationAllowed = true,
  resumeDraft = false,
  error,
  initialType = 'url',
  heading = 'Crea un nuovo QR',
  intro,
  loggedIn = false,
  preferSmart = false,
  modelLink,
  initialModel = '',
}: {
  initialModel?: string;
  preferSmart?: boolean;
  modelLink?: string;
  initialType?: QrDestinationType;
  heading?: string;
  intro?: string;
  loggedIn?: boolean;
  host: string;
  authenticated: boolean;
  customizationAllowed?: boolean;
  resumeDraft?: boolean;
  error?: string;
}) {
  const [model, setModel] = useState(initialModel);

  const formRef = useRef<HTMLFormElement>(null);
  const resumedSubmission = useRef(false);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [destinationType, setDestinationType] = useState<QrDestinationType>(initialType);
  const [destinationFields, setDestinationFields] = useState<QrDestinationFields>({
    ...EMPTY_DESTINATION_FIELDS,
  });
  const [destinationLabel, setDestinationLabel] = useState('Destinazione principale');
  const [templateId, setTemplateId] = useState('signal');
  const [design, setDesign] = useState<QrDesignState>({ ...DEFAULT_QR_UI_DESIGN });
  const [draftRestored, setDraftRestored] = useState(false);
  const [smartPanelOpen, setSmartPanelOpen] = useState(preferSmart);
  const [slugAvailability, setSlugAvailability] = useState<SlugAvailability>('idle');
  const { feedback, complete, clear } = useExportFeedback();
  const [downloadError, setDownloadError] = useState('');
  const [format, setFormat] = useState<'png' | 'svg'>('png');
  const [downloadingFormat, setDownloadingFormat] = useState<'png' | 'svg' | null>(null);
  const deferredSlug = useDeferredValue(slug);
  const staticPayload = useMemo(
    () => buildQrPayload(destinationType, destinationFields),
    [destinationFields, destinationType],
  );
  const deferredStaticPayload = useDeferredValue(staticPayload);
  const previewPayload =
    authenticated || preferSmart
      ? `https://${host}/${validateSlug(deferredSlug).ok ? deferredSlug : 'il-tuo-link'}?src=qr`
      : (deferredStaticPayload ?? PLACEHOLDER_QR_PAYLOAD);
  const destinationUrl = destinationFields.url;
  const destinationOption =
    DESTINATION_OPTIONS.find((option) => option.id === destinationType) ?? DESTINATION_OPTIONS[0]!;
  const isWifi = destinationType === 'wifi';
  const dynamicQr = authenticated || preferSmart;
  const generic = initialType === 'url' && !modelLink && !preferSmart;
  const slugValid = validateSlug(slug).ok;
  const urlValid = destinationOption.smartEligible && staticPayload !== null;
  const staticReady = staticPayload !== null;
  const shownSlugAvailability: SlugAvailability = !slug
    ? 'idle'
    : slugValid
      ? slugAvailability
      : 'invalid';
  const hasContent = authenticated || preferSmart ? slugValid : staticReady;
  const { url: previewUrl, error: previewError } = useMemo(() => {
    try {
      return { url: imageUrl(staticSvg(previewPayload, design)), error: null };
    } catch (error) {
      return { url: null, error };
    }
  }, [previewPayload, design]);
  const smartReady =
    !(previewError instanceof QrColorError) &&
    slugValid &&
    urlValid &&
    (authenticated ? title.trim() !== '' : slugAvailability === 'available');
  useEffect(() => {
    if (!resumeDraft) return;
    const draft = readStoredDraft();
    if (draft === null) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setTitle(draft.title);
      setSlug(draft.slug);
      setDestinationType(draft.destinationType);
      setDestinationFields(draft.destinationFields);
      setDestinationLabel(draft.destinationLabel);
      setTemplateId(draft.templateId);
      setDesign(draft.design);
      setDraftRestored(true);
    });
    return () => {
      active = false;
    };
  }, [resumeDraft]);

  useEffect(() => {
    if (authenticated || !smartPanelOpen) return;
    const validation = validateSlug(slug);
    if (!validation.ok) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSlugAvailability('checking');
      void fetch(`/api/slugs/availability?slug=${encodeURIComponent(slug)}`, {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) throw new Error('availability request failed');
          return (await response.json()) as { available: boolean };
        })
        .then((result) => setSlugAvailability(result.available ? 'available' : 'taken'))
        .catch((requestError: unknown) => {
          if ((requestError as { name?: string }).name !== 'AbortError') {
            setSlugAvailability('error');
          }
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [authenticated, slug, smartPanelOpen]);

  useEffect(() => {
    if (!authenticated || !draftRestored || !smartReady || resumedSubmission.current) return;
    resumedSubmission.current = true;
    formRef.current?.requestSubmit();
  }, [authenticated, draftRestored, smartReady]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    if (authenticated) return;
    event.preventDefault();
    if (!smartReady || !smartPanelOpen) return;
    const draft: StoredDraft = {
      title: title || suggestedTitle(destinationUrl),
      slug,
      destinationUrl,
      destinationLabel,
      destinationType,
      destinationFields: { ...EMPTY_DESTINATION_FIELDS, url: destinationUrl },
      templateId,
      design,
    };
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    window.location.assign(loggedIn ? '/links/new?riprendi=1' : '/registrazione?draft=1');
  }

  function openSmartPanel(): void {
    if (!urlValid) return;
    if (slug === '') {
      setSlug(suggestedSlug(destinationUrl));
      setSlugAvailability('idle');
    }
    setSmartPanelOpen(true);
  }

  async function downloadStaticQr(format: 'png' | 'svg'): Promise<void> {
    if (staticPayload === null || downloadingFormat !== null) return;
    clear();
    setDownloadingFormat(format);
    try {
      setDownloadError('');
      downloadBlob(
        await staticFile(staticPayload, design, format),
        'puntaqui-qr-' + destinationType + '.' + format,
      );
      complete('QR ' + format.toUpperCase() + ' pronto');
    } catch {
      setDownloadError(
        'Impossibile leggere il QR. Riduci il testo o scegli il modello Essenziale.',
      );
    } finally {
      setDownloadingFormat(null);
    }
  }

  if (!authenticated && model) {
    const food = model === 'ristorante';
    return (
      <main className="shell model-intro">
        <section>
          <h1>{food ? 'Crea il QR del tuo ristorante' : 'Crea il QR del tuo evento'}</h1>
          <p>
            {food
              ? 'Prova gli orari di esempio. Il QR apre il menu del pranzo, quello della cena o la pagina per prenotare.'
              : 'Prova le date del festival. Il QR sulla locandina apre una pagina diversa prima, durante e dopo l’evento.'}
          </p>
          <ScheduleExample food={food} />
          <p>
            {food
              ? 'Inserisci i link ai tuoi menu e alle prenotazioni'
              : 'Scegli le tue date e inserisci i 3 link'}{' '}
            dopo l’accesso. L’account è gratuito.
          </p>
          <div className="actions-row">
            <Link className="btn btn-accent" href={'/registrazione?modello=' + model}>
              Registrati gratis
            </Link>
            <Link className="btn btn-ghost" href={'/login?modello=' + model}>
              Accedi
            </Link>
          </div>
        </section>
      </main>
    );
  }
  return (
    <main className="shell create-workspace">
      {error !== undefined && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <form
        ref={formRef}
        action={authenticated ? createLinkAction : undefined}
        onSubmit={handleSubmit}
        className="qr-editor"
      >
        <FormActivity label="Creo il link…" />
        <div className="editor-fields">
          <header className="workspace-heading">
            <h1>
              {authenticated && model ? (
                model === 'evento' ? (
                  'QR per il tuo evento'
                ) : (
                  'QR per il tuo ristorante'
                )
              ) : isWifi ? (
                <>
                  Condividi il <em>Wi-Fi</em>
                </>
              ) : destinationType !== initialType ? (
                <>
                  QR per <em>{destinationOption.name}</em>
                </>
              ) : (
                heading
              )}
            </h1>
            {destinationType === initialType && !isWifi && intro && <p className="lead">{intro}</p>}
            {modelLink && (
              <Link className="case-action" href={modelLink}>
                Usa il modello Ristorante <Icon name="arrow" size={18} />
              </Link>
            )}
          </header>
          {authenticated && (
            <section className="form-card">
              <label className="field">
                Modello
                <select
                  name="model"
                  value={model}
                  onChange={(event) => {
                    setModel(event.target.value);
                    setDestinationType('url');
                  }}
                >
                  <option value="">Link singolo</option>
                  <option value="ristorante">Ristorante</option>
                  <option value="evento">Evento</option>
                </select>
              </label>
              <label className="field">
                <span>Nome del QR</span>
                <input
                  type="text"
                  name="title"
                  placeholder={
                    model === 'evento' ? 'Festival in cortile' : 'Menu ristorante, estate 2026'
                  }
                  maxLength={200}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  required
                />
              </label>
            </section>
          )}

          <section className="form-card">
            {authenticated && model ? (
              <div key={model}>
                <label className="field">
                  {model === 'ristorante'
                    ? 'Menu pranzo (11:00–15:00)'
                    : 'Biglietti fino all’inizio'}
                  <input type="url" required name="firstUrl" />
                </label>
                <label className="field">
                  {model === 'ristorante'
                    ? 'Menu cena (18:00–23:30)'
                    : 'Programma durante l’evento'}
                  <input type="url" required name="secondUrl" />
                </label>
                {model === 'evento' && (
                  <div className="field-grid">
                    <label className="field">
                      Inizio (ora italiana)
                      <input type="datetime-local" name="startsAt" required />
                    </label>
                    <label className="field">
                      Fine (ora italiana)
                      <input type="datetime-local" name="endsAt" required />
                    </label>
                  </div>
                )}
                <label className="field">
                  {model === 'evento' ? 'Materiali dopo l’evento' : 'Prenotazioni fuori orario'}
                  <input
                    type="url"
                    required
                    name="destinationUrl"
                    value={destinationUrl}
                    onChange={(e) =>
                      setDestinationFields({ ...destinationFields, url: e.target.value })
                    }
                  />
                </label>
                <input
                  type="hidden"
                  name="destinationLabel"
                  value={model === 'evento' ? 'Materiali' : 'Prenotazioni'}
                />
                <p className="hint">Potrai modificare gli orari nella scheda Programmazione.</p>
              </div>
            ) : (
              <QrDestinationControls
                type={destinationType}
                fields={destinationFields}
                smartMode={dynamicQr}
                showPicker={generic}
                onTypeChange={(nextType) => {
                  setDestinationType(nextType);
                  setSmartPanelOpen(preferSmart);
                }}
                onFieldsChange={setDestinationFields}
              />
            )}
            {authenticated && (
              <div className="field-grid">
                <label className="field">
                  <span>URL breve</span>
                  <span className="input-prefix">
                    <span>{host}/</span>
                    <input
                      type="text"
                      name="slug"
                      placeholder="menu"
                      pattern="[A-Za-z0-9-]{1,64}"
                      value={slug}
                      onChange={(event) => setSlug(event.target.value.toLowerCase())}
                      required
                    />
                  </span>
                  <small>
                    Minuscole, numeri e trattini. Lo slug non cambia dopo la pubblicazione.
                  </small>
                </label>
                {!model && (
                  <label className="field">
                    <span>Etichetta della destinazione</span>
                    <input
                      type="text"
                      name="destinationLabel"
                      value={destinationLabel}
                      maxLength={120}
                      onChange={(event) => setDestinationLabel(event.target.value)}
                    />
                  </label>
                )}
              </div>
            )}
          </section>

          <details className="editor-options" id="aspetto">
            <summary>Altre opzioni</summary>
            {isWifi && (
              <WifiOptions fields={destinationFields} onFieldsChange={setDestinationFields} />
            )}
            {customizationAllowed ? (
              <QrDesignControls
                design={design}
                templateId={templateId}
                onDesignChange={(nextDesign) => {
                  setDesign(nextDesign);
                  setTemplateId('custom');
                }}
                onTemplateChange={(nextTemplateId, nextDesign) => {
                  setTemplateId(nextTemplateId);
                  setDesign(nextDesign);
                }}
              />
            ) : (
              <div className="feature-lock">
                <div>
                  <strong>Personalizzazione QR</strong>
                  <p>Personalizza il QR e verifica la leggibilità prima della stampa.</p>
                </div>
                <Link href="/gratuito" className="btn btn-ghost btn-small">
                  Funzioni e limiti
                </Link>
              </div>
            )}
          </details>
          <input type="hidden" name="foreground" value={design.foreground} />
          <input type="hidden" name="background" value={design.background} />
          <input type="hidden" name="moduleShape" value={design.moduleShape} />
          <input type="hidden" name="finderShape" value={design.finderShape} />
          <input type="hidden" name="backgroundShape" value={design.backgroundShape} />
          <input type="hidden" name="padding" value={design.padding} />
          <input type="hidden" name="borderRadius" value={design.borderRadius} />
          <input type="hidden" name="frameText" value={design.frameText} />
          <input type="hidden" name="resumeDraft" value={resumeDraft ? '1' : '0'} />
          {authenticated ? (
            <>
              <p className="editor-note">
                Salva la bozza per aggiungere un logo, impostare gli orari o pubblicare il QR.
              </p>
              <button type="submit" className="btn btn-accent btn-wide" disabled={!smartReady}>
                Salva il QR <Icon name="arrow" size={17} />
              </button>
            </>
          ) : (
            <>
              {!preferSmart && (
                <>
                  <div className="editor-download">
                    {feedback}
                    <button
                      type="button"
                      className="btn btn-accent"
                      disabled={!staticReady || !previewUrl || downloadingFormat !== null}
                      onClick={() => void downloadStaticQr(format)}
                    >
                      <Icon name="download" />
                      {downloadingFormat ? 'Preparo il QR…' : 'Scarica il QR'}
                    </button>
                    <select
                      aria-label="Formato di download"
                      value={format}
                      disabled={downloadingFormat !== null}
                      onChange={(event) => setFormat(event.target.value === 'svg' ? 'svg' : 'png')}
                    >
                      <option value="png">PNG</option>
                      <option value="svg">SVG</option>
                    </select>
                  </div>
                  {downloadError && <p role="alert">{downloadError}</p>}
                </>
              )}
              {destinationOption.smartEligible && !smartPanelOpen ? (
                <button
                  type="button"
                  className="upgrade-link"
                  disabled={!urlValid}
                  onClick={openSmartPanel}
                >
                  Crea un QR dinamico <Icon name="arrow" size={17} />
                </button>
              ) : destinationOption.smartEligible ? (
                <section className="smart-upgrade-panel" aria-live="polite">
                  {!preferSmart && (
                    <header>
                      <h3>QR nuovo</h3>
                      <button type="button" onClick={() => setSmartPanelOpen(false)}>
                        Chiudi
                      </button>
                    </header>
                  )}
                  <label className="field">
                    <span>URL breve</span>
                    <span className="input-prefix">
                      <span>{host}/</span>
                      <input
                        type="text"
                        name="slug"
                        pattern="[A-Za-z0-9-]{1,64}"
                        value={slug}
                        onChange={(event) => {
                          setSlug(event.target.value.toLowerCase());
                          setSlugAvailability('idle');
                        }}
                        required
                      />
                    </span>
                    <small className={`slug-availability is-${shownSlugAvailability}`}>
                      {shownSlugAvailability === 'idle' &&
                        'Scegli un nome breve, ad esempio menu-centro.'}
                      {shownSlugAvailability === 'checking' && 'Controllo disponibilità...'}
                      {shownSlugAvailability === 'available' && 'URL disponibile.'}
                      {shownSlugAvailability === 'taken' && 'Questo URL è già stato scelto.'}
                      {shownSlugAvailability === 'invalid' &&
                        'Usa lettere minuscole, numeri e trattini. Alcuni nomi sono riservati.'}
                      {shownSlugAvailability === 'error' &&
                        'Controllo non disponibile. Riprova tra poco.'}
                    </small>
                  </label>
                  <p className="smart-qr-warning">
                    {preferSmart
                      ? 'Conferma la tua email e pubblica il link prima di condividerlo.'
                      : 'Verrà generato un QR diverso. Quello statico già scaricato continuerà ad aprire direttamente la destinazione.'}
                  </p>
                  <button type="submit" className="btn btn-accent btn-wide" disabled={!smartReady}>
                    {loggedIn ? 'Continua nel tuo account' : 'Continua con account gratuito'}{' '}
                    <Icon name="arrow" size={17} />
                  </button>
                </section>
              ) : (
                <p className="editor-note">
                  {isWifi ? (
                    destinationFields.wifiSecurity === 'nopass' ? (
                      'Rete senza password. Il QR viene creato su questo dispositivo.'
                    ) : (
                      'La password resta sul tuo dispositivo. Chi vede il QR può leggerla.'
                    )
                  ) : (
                    <>
                      <span>Questo QR resta statico.</span> Il contenuto rimane nel browser.
                    </>
                  )}
                </p>
              )}
            </>
          )}
        </div>
        <aside id="risultato" className="editor-result" aria-label="Anteprima">
          <QrTicket
            badge={dynamicQr ? 'arrow' : destinationOption.icon}
            label={
              dynamicQr
                ? host + '/' + (slug || 'il-tuo-link')
                : isWifi && destinationFields.ssid.trim()
                  ? destinationFields.ssid
                  : destinationOption.name
            }
            pending={previewUrl !== null && !hasContent}
          >
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Anteprima del QR in creazione" />
            ) : (
              <p role="alert">
                {previewError instanceof QrColorError
                  ? previewError.message
                  : 'Riduci il contenuto del QR.'}
              </p>
            )}
          </QrTicket>
        </aside>
      </form>
      <div className="editor-links">
        {dynamicQr ? (
          <Link href="/generatore-qr-code-gratis">Crea un QR statico</Link>
        ) : (
          <>
            {!generic && <Link href="/generatore-qr-code-gratis">Altri tipi di QR</Link>}
            <Link href="/qr-code-dinamico-gratis">Come funziona il QR dinamico</Link>
            <BulkQr design={design} />
          </>
        )}
        {authenticated && <Link href="/dashboard">Torna alla dashboard</Link>}
      </div>
    </main>
  );
}
