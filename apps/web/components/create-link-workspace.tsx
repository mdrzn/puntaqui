'use client';

import { staticFile, staticSvg, imageUrl, downloadBlob } from '@/lib/static-qr';
import { BulkQr } from './bulk-qr';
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
  type QrDestinationFields,
  type QrDestinationType,
} from '@/components/qr-destination-controls';
import {
  DEFAULT_QR_UI_DESIGN,
  QrDesignControls,
  QR_TEMPLATES,
  type QrDesignState,
} from '@/components/qr-design-controls';

const DRAFT_STORAGE_KEY = 'puntaqui.qr-draft.v2';
const PLACEHOLDER_QR_PAYLOAD = 'https://puntaqui.it/';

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
  const [downloadError, setDownloadError] = useState('');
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
  const templateName =
    QR_TEMPLATES.find((candidate) => candidate.id === templateId)?.name ?? 'Personalizzato';
  const slugValid = validateSlug(slug).ok;
  const urlValid = destinationOption.smartEligible && staticPayload !== null;
  const staticReady = staticPayload !== null;
  const smartReady = authenticated
    ? title.trim() !== '' && slugValid && urlValid
    : slugValid && slugAvailability === 'available' && urlValid;
  const shownSlugAvailability: SlugAvailability = !slug
    ? 'idle'
    : slugValid
      ? slugAvailability
      : 'invalid';
  const hasContent = authenticated || preferSmart ? slugValid : staticReady;
  const previewUrl = useMemo(() => {
    try {
      return imageUrl(staticSvg(previewPayload, design));
    } catch {
      return null;
    }
  }, [previewPayload, design]);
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
    setDownloadingFormat(format);
    try {
      setDownloadError('');
      downloadBlob(
        await staticFile(staticPayload, design, format),
        'puntaqui-qr-' + destinationType + '.' + format,
      );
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
      <main className="shell create-workspace">
        <section className="workspace-heading">
          <h1>{food ? 'Crea il QR del tuo ristorante' : 'Crea il QR del tuo evento'}</h1>
          <p className="lead">
            {food
              ? 'Prepara i link per pranzo, cena e prenotazioni. Potrai aggiungere altre fasce e cambiare gli orari.'
              : 'Prepara i link per biglietti, programma e materiali. Scegli quando inizia e finisce l’evento.'}
          </p>
          <div className="steps">
            {(food
              ? [
                  ['11:00 – 15:00', 'Menu pranzo'],
                  ['18:00 – 23:30', 'Menu cena'],
                  ['Altri orari', 'Prenotazioni'],
                ]
              : [
                  ['Prima', 'Biglietti'],
                  ['Durante', 'Programma'],
                  ['Dopo', 'Materiali'],
                ]
            ).map(([when, what]) => (
              <div key={when}>
                <p>{when}</p>
                <h2>{what}</h2>
              </div>
            ))}
          </div>
          <p>Per salvare le regole e pubblicare il QR serve un account gratuito.</p>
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
      <header className="workspace-heading">
        <h1>{heading}</h1>
        <p className="lead">
          {intro ??
            (authenticated
              ? 'Scegli un indirizzo breve. Dopo il salvataggio potrai pubblicare il QR e cambiare la destinazione.'
              : 'Scarica un QR statico gratis. Il contenuto resta nel browser e sarà fisso dopo la stampa.')}
        </p>
        <div className="creator-shortcuts">
          {authenticated || preferSmart ? (
            <Link href="/generatore-qr-code-gratis">Voglio un QR statico</Link>
          ) : (
            <>
              <Link href="/qr-code-dinamico-gratis">Mi serve un QR modificabile</Link>
              <a
                href="#csv"
                onClick={() => document.getElementById('csv')?.setAttribute('open', '')}
              >
                Genera da CSV
              </a>
            </>
          )}
        </div>
        {modelLink && (
          <Link className="btn btn-accent" href={modelLink}>
            Usa il modello Ristorante
          </Link>
        )}
      </header>

      {error !== undefined && <p className="notice">{error}</p>}

      <form
        ref={formRef}
        action={authenticated ? createLinkAction : undefined}
        onSubmit={handleSubmit}
        className="create-grid"
      >
        <div className="create-form-stack" data-dynamic={authenticated}>
          {authenticated && (
            <section className="form-card">
              <label className="field">
                Modello
                <select
                  name="model"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                >
                  <option value="">Link singolo</option>
                  <option value="ristorante">Ristorante</option>
                  <option value="evento">Evento</option>
                </select>
              </label>
              <div className="form-card-heading">
                <span className="form-step">1</span>
                <div>
                  <h2>Informazioni</h2>
                  <p>Un nome chiaro per ritrovarlo nella dashboard.</p>
                </div>
                <Icon name="check" size={19} />
              </div>
              <label className="field">
                <span>Nome del QR</span>
                <input
                  type="text"
                  name="title"
                  placeholder="Menu ristorante, estate 2026"
                  maxLength={200}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  required
                />
              </label>
            </section>
          )}

          <section className="form-card">
            <div className="form-card-heading">
              <span className="form-step">{authenticated ? '2' : '1'}</span>
              <div>
                <h2>Destinazione</h2>
                <p>
                  {authenticated || preferSmart
                    ? 'Quale pagina vuoi aprire?'
                    : 'Cosa vuoi inserire nel QR?'}
                </p>
              </div>
              <Icon name="link" size={19} />
            </div>
            {authenticated && model && (
              <p>
                {model === 'ristorante'
                  ? 'Usa come destinazione principale le prenotazioni fuori orario.'
                  : 'Usa come destinazione principale i materiali da mostrare dopo l’evento.'}
              </p>
            )}
            <QrDestinationControls
              type={destinationType}
              fields={destinationFields}
              smartMode={authenticated || preferSmart}
              onTypeChange={(nextType) => {
                setDestinationType(nextType);
                setSmartPanelOpen(preferSmart);
              }}
              onFieldsChange={setDestinationFields}
            />
            {authenticated && model && (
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
                <p>Potrai modificare gli orari nella scheda Programmazione.</p>
              </div>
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
              </div>
            )}
            {authenticated && (
              <div className="option-row">
                <span className="icon-tile">
                  <Icon name="calendar" />
                </span>
                <div>
                  <strong>Programmazione</strong>
                  <p>Inclusa gratuitamente. Si configura dopo la creazione.</p>
                </div>
                <span className="option-status">Incluso</span>
              </div>
            )}
          </section>

          <section className="form-card">
            <div className="form-card-heading">
              <span className="form-step">{authenticated ? '3' : '2'}</span>
              <div>
                <h2 id="aspetto">Aspetto</h2>
                <p>Scegli un modello o modifica colori e forme.</p>
              </div>
              <Icon name="pen" size={19} />
            </div>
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
            <div className="qr-logo-locked">
              <span className="destination-icon">
                <Icon name="package" size={18} />
              </span>
              <div>
                <strong>Logo al centro</strong>
                <p>
                  {authenticated
                    ? 'Potrai caricarlo subito dopo il salvataggio, con verifica automatica della leggibilità.'
                    : 'Richiede un account: il file viene ricodificato e verificato prima del download.'}
                </p>
              </div>
              <span className="option-status">Dopo</span>
            </div>
          </section>

          {authenticated && (
            <section className="form-card form-card-compact">
              <div className="form-card-heading">
                <span className="form-step">4</span>
                <div>
                  <h2>Salva</h2>
                  <p>Il QR nasce come bozza e viene pubblicato solo dopo le verifiche.</p>
                </div>
                <Icon name="shield" size={19} />
              </div>
            </section>
          )}

          <a className="btn btn-ghost preview-return" href="#risultato">
            Torna all’anteprima
          </a>
          <input type="hidden" name="foreground" value={design.foreground} />
          <input type="hidden" name="background" value={design.background} />
          <input type="hidden" name="moduleShape" value={design.moduleShape} />
          <input type="hidden" name="finderShape" value={design.finderShape} />
          <input type="hidden" name="backgroundShape" value={design.backgroundShape} />
          <input type="hidden" name="padding" value={design.padding} />
          <input type="hidden" name="borderRadius" value={design.borderRadius} />
          <input type="hidden" name="frameText" value={design.frameText} />
          <input type="hidden" name="resumeDraft" value={resumeDraft ? '1' : '0'} />
        </div>

        <aside id="risultato" className="live-preview-card">
          <header>
            <div>
              <h2>
                {authenticated
                  ? 'Il tuo QR dinamico'
                  : preferSmart
                    ? 'Il tuo link breve'
                    : 'Il tuo QR statico'}
              </h2>
            </div>
            <a className="preview-jump" href="#aspetto">
              Personalizza
            </a>
          </header>
          <div className="preview-stage">
            {!hasContent && (
              <span className="preview-hint">
                {authenticated || preferSmart ? 'Scegli un URL breve' : 'Inserisci il contenuto'}
              </span>
            )}
            <div
              className="print-preview"
              data-placeholder={!hasContent}
              style={{ background: design.background }}
            >
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="Anteprima del QR in creazione" />
              ) : (
                <p role="alert">Riduci il contenuto o aumenta il contrasto.</p>
              )}
              <span style={{ color: design.foreground }}>
                {authenticated || preferSmart
                  ? `${host}/${slug || 'il-tuo-link'}`
                  : destinationOption.name}
              </span>
            </div>
          </div>
          <dl className="preview-summary">
            <div>
              <dt>Tipo</dt>
              <dd>{authenticated || preferSmart ? 'QR dinamico' : 'QR statico'}</dd>
            </div>
            <div>
              <dt>Modello</dt>
              <dd>{templateName}</dd>
            </div>
            <div>
              <dt>Stato</dt>
              <dd>
                {!hasContent
                  ? 'Da completare'
                  : !previewUrl
                    ? 'Da correggere'
                    : authenticated || preferSmart
                      ? 'Bozza'
                      : 'Pronto'}
              </dd>
            </div>
          </dl>
          {authenticated ? (
            <>
              <div className="validation-list">
                <span data-valid={title.trim() !== ''}>
                  <Icon name="check" size={15} /> Nome
                </span>
                <span data-valid={slugValid}>
                  <Icon name="check" size={15} /> URL breve
                </span>
                <span data-valid={urlValid}>
                  <Icon name="check" size={15} /> Destinazione
                </span>
              </div>
              <button type="submit" className="btn btn-accent btn-wide" disabled={!smartReady}>
                Salva il QR <Icon name="arrow" size={17} />
              </button>
            </>
          ) : (
            <>
              {!preferSmart && (
                <>
                  {!staticReady ? (
                    <button type="button" className="btn btn-accent btn-wide" disabled>
                      Inserisci una destinazione
                    </button>
                  ) : (
                    <div className="static-download-actions">
                      <button
                        type="button"
                        className="btn btn-accent btn-wide"
                        disabled={!previewUrl || downloadingFormat !== null}
                        onClick={() => void downloadStaticQr('png')}
                      >
                        {downloadingFormat === 'png' ? 'Preparo il PNG...' : 'Scarica PNG'}{' '}
                        <Icon name="arrow" size={17} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-wide"
                        disabled={!previewUrl || downloadingFormat !== null}
                        onClick={() => void downloadStaticQr('svg')}
                      >
                        {downloadingFormat === 'svg' ? 'Preparo lo SVG...' : 'Scarica SVG'}
                      </button>
                    </div>
                  )}
                  {downloadError && <p role="alert">{downloadError}</p>}
                  <p className="preview-save-note">
                    PNG per schermi e documenti. SVG per la stampa.
                  </p>
                </>
              )}
              {destinationOption.smartEligible && !smartPanelOpen ? (
                <section className="smart-upgrade-prompt">
                  <strong>Vuoi cambiare la destinazione in futuro?</strong>
                  <p>
                    Crea un QR dinamico gratuito prima di stampare. Potrai aggiornare il link e
                    vedere quante volte viene aperto.
                  </p>
                  <button
                    type="button"
                    className="btn btn-ghost btn-wide"
                    disabled={!urlValid}
                    onClick={openSmartPanel}
                  >
                    Crea un QR dinamico <Icon name="arrow" size={17} />
                  </button>
                </section>
              ) : destinationOption.smartEligible ? (
                <section className="smart-upgrade-panel" aria-live="polite">
                  <header>
                    <div>
                      <h3>Scegli il tuo URL PuntaQui</h3>
                    </div>
                    <button
                      type="button"
                      hidden={preferSmart}
                      onClick={() => setSmartPanelOpen(false)}
                    >
                      Chiudi
                    </button>
                  </header>
                  <div className="smart-route-visual" aria-label="Percorso del nuovo QR dinamico">
                    <span>{preferSmart ? 'QR dinamico' : 'QR nuovo'}</span>
                    <Icon name="arrow" size={15} />
                    <strong>
                      {host}/{slug || 'menu'}
                    </strong>
                    <Icon name="arrow" size={15} />
                    <span className="route-destination">{destinationUrl}</span>
                  </div>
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
                <section className="static-purpose-note">
                  <strong>Questo QR resta statico.</strong>
                  <p>
                    Il browser genera il codice sul tuo dispositivo. Chiunque lo scansioni può
                    leggerne il contenuto.
                  </p>
                </section>
              )}
            </>
          )}
          <Link href={authenticated || loggedIn ? '/dashboard' : '/'} className="preview-cancel">
            Annulla
          </Link>
        </aside>
      </form>
      {!authenticated && !preferSmart && <BulkQr design={design} />}
    </main>
  );
}
