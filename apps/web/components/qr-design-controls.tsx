'use client';

export interface QrDesignState {
  foreground: string;
  background: string;
  moduleShape: 'square' | 'rounded' | 'dots';
  finderShape: 'square' | 'rounded' | 'circle';
  backgroundShape: 'square' | 'rounded' | 'circle';
  padding: number;
  borderRadius: number;
  frameText: string;
}

interface QrTemplate extends QrDesignState {
  id: string;
  name: string;
  note: string;
}

export const QR_TEMPLATES: readonly QrTemplate[] = [
  {
    id: 'essential',
    name: 'Essenziale',
    note: 'Massima compatibilità',
    foreground: '#071c1a',
    background: '#ffffff',
    moduleShape: 'square',
    finderShape: 'square',
    backgroundShape: 'square',
    padding: 4,
    borderRadius: 0,
    frameText: '',
  },
  {
    id: 'signal',
    name: 'Segnale',
    note: 'Il carattere PuntaQui',
    foreground: '#172045',
    background: '#ffffff',
    moduleShape: 'rounded',
    finderShape: 'rounded',
    backgroundShape: 'rounded',
    padding: 5,
    borderRadius: 4,
    frameText: '',
  },
  {
    id: 'hospitality',
    name: 'Ospitalità',
    note: 'Menu e accoglienza',
    foreground: '#114b42',
    background: '#fffaf0',
    moduleShape: 'rounded',
    finderShape: 'circle',
    backgroundShape: 'rounded',
    padding: 6,
    borderRadius: 7,
    frameText: 'APRI IL MENU',
  },
  {
    id: 'event',
    name: 'Evento',
    note: 'Campagne e occasioni',
    foreground: '#071c1a',
    background: '#fff7f3',
    moduleShape: 'dots',
    finderShape: 'rounded',
    backgroundShape: 'circle',
    padding: 7,
    borderRadius: 8,
    frameText: 'SCOPRI DI PIÙ',
  },
] as const;

function templateDesign(template: QrTemplate): QrDesignState {
  return {
    foreground: template.foreground,
    background: template.background,
    moduleShape: template.moduleShape,
    finderShape: template.finderShape,
    backgroundShape: template.backgroundShape,
    padding: template.padding,
    borderRadius: template.borderRadius,
    frameText: template.frameText,
  };
}

export const DEFAULT_QR_UI_DESIGN: QrDesignState = templateDesign(QR_TEMPLATES[1]!);

const FRAME_PRESETS = ['SCANSIONA QUI', 'APRI IL MENU', 'SCOPRI DI PIÙ', 'PRENOTA ORA'];

function isHex(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function ShapePreview({ kind }: { kind: QrDesignState['moduleShape'] }) {
  return <span className={`qr-shape-preview module-${kind}`} aria-hidden="true" />;
}

function FinderPreview({ kind }: { kind: QrDesignState['finderShape'] }) {
  return <span className={`qr-finder-preview finder-${kind}`} aria-hidden="true" />;
}

function BackgroundPreview({ kind }: { kind: QrDesignState['backgroundShape'] }) {
  return <span className={`qr-background-preview background-${kind}`} aria-hidden="true" />;
}

export function QrDesignControls({
  design,
  templateId,
  onDesignChange,
  onTemplateChange,
}: {
  design: QrDesignState;
  templateId: string;
  onDesignChange: (design: QrDesignState) => void;
  onTemplateChange: (templateId: string, design: QrDesignState) => void;
}) {
  const minimumPadding = design.moduleShape === 'dots' ? 5 : 4;

  function patch(change: Partial<QrDesignState>): void {
    onDesignChange({ ...design, ...change });
  }

  function chooseTemplate(id: string): void {
    const template = QR_TEMPLATES.find((candidate) => candidate.id === id) ?? QR_TEMPLATES[1]!;
    onTemplateChange(template.id, templateDesign(template));
  }

  return (
    <div className="qr-customizer">
      <div className="qr-template-toolbar">
        <label>
          <span>Modello</span>
          <select
            aria-label="Modello QR"
            value={templateId}
            onChange={(event) => chooseTemplate(event.target.value)}
          >
            {QR_TEMPLATES.map((template) => (
              <option value={template.id} key={template.id}>
                {template.name}
              </option>
            ))}
            {templateId === 'custom' && <option value="custom">Personalizzato</option>}
          </select>
        </label>
        <span className="qr-template-note">
          {QR_TEMPLATES.find((template) => template.id === templateId)?.note ??
            'Configurazione personalizzata'}
        </span>
        <button type="button" onClick={() => chooseTemplate('signal')}>
          Ripristina
        </button>
      </div>

      <section className="qr-control-group">
        <p className="qr-control-title">Disegno QR</p>
        <div className="qr-control-columns">
          <fieldset>
            <legend>Moduli</legend>
            <div className="qr-visual-options">
              {(['square', 'rounded', 'dots'] as const).map((shape) => (
                <button
                  type="button"
                  key={shape}
                  aria-label={
                    shape === 'square'
                      ? 'Moduli quadrati'
                      : shape === 'rounded'
                        ? 'Moduli arrotondati'
                        : 'Moduli a punti'
                  }
                  aria-pressed={design.moduleShape === shape}
                  onClick={() =>
                    patch({
                      moduleShape: shape,
                      padding: shape === 'dots' ? Math.max(5, design.padding) : design.padding,
                    })
                  }
                >
                  <ShapePreview kind={shape} />
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Angoli di lettura</legend>
            <div className="qr-visual-options">
              {(['square', 'rounded', 'circle'] as const).map((shape) => (
                <button
                  type="button"
                  key={shape}
                  aria-label={
                    shape === 'square'
                      ? 'Angoli quadrati'
                      : shape === 'rounded'
                        ? 'Angoli arrotondati'
                        : 'Angoli circolari'
                  }
                  aria-pressed={design.finderShape === shape}
                  onClick={() => patch({ finderShape: shape })}
                >
                  <FinderPreview kind={shape} />
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="qr-color-grid">
          <label className="qr-color-field">
            <span>Colore QR</span>
            <span>
              <input
                type="color"
                value={design.foreground}
                onChange={(event) => patch({ foreground: event.target.value })}
                aria-label="Scegli il colore del QR"
              />
              <input
                type="text"
                value={design.foreground.toUpperCase()}
                maxLength={7}
                onChange={(event) => {
                  if (isHex(event.target.value)) patch({ foreground: event.target.value });
                }}
                aria-label="Codice colore del QR"
              />
            </span>
          </label>
          <label className="qr-color-field">
            <span>Colore sfondo</span>
            <span>
              <input
                type="color"
                value={design.background}
                onChange={(event) => patch({ background: event.target.value })}
                aria-label="Scegli il colore dello sfondo"
              />
              <input
                type="text"
                value={design.background.toUpperCase()}
                maxLength={7}
                onChange={(event) => {
                  if (isHex(event.target.value)) patch({ background: event.target.value });
                }}
                aria-label="Codice colore dello sfondo"
              />
            </span>
          </label>
        </div>
      </section>

      <section className="qr-control-group">
        <p className="qr-control-title">Sfondo e spazio</p>
        <div className="qr-control-columns">
          <fieldset>
            <legend>Forma dello sfondo</legend>
            <div className="qr-visual-options qr-background-options">
              {(['square', 'rounded', 'circle'] as const).map((shape) => (
                <button
                  type="button"
                  key={shape}
                  aria-label={
                    shape === 'square'
                      ? 'Sfondo quadrato'
                      : shape === 'rounded'
                        ? 'Sfondo arrotondato'
                        : 'Sfondo circolare'
                  }
                  aria-pressed={design.backgroundShape === shape}
                  onClick={() => patch({ backgroundShape: shape })}
                >
                  <BackgroundPreview kind={shape} />
                </button>
              ))}
            </div>
          </fieldset>
          <div className="qr-number-controls">
            <label>
              <span>Margine</span>
              <input
                type="range"
                min={minimumPadding}
                max="12"
                value={Math.max(minimumPadding, design.padding)}
                onChange={(event) => patch({ padding: Number(event.target.value) })}
              />
              <output>{Math.max(minimumPadding, design.padding)}</output>
            </label>
            <label>
              <span>Raggio angoli</span>
              <input
                type="range"
                min="0"
                max="12"
                value={design.borderRadius}
                disabled={design.backgroundShape === 'circle'}
                onChange={(event) => patch({ borderRadius: Number(event.target.value) })}
              />
              <output>{design.borderRadius}</output>
            </label>
          </div>
        </div>
      </section>

      <section className="qr-control-group qr-frame-group">
        <div>
          <p className="qr-control-title">Cornice e testo</p>
          <small>Aggiunge un invito sotto il codice senza ridurne la leggibilità.</small>
        </div>
        <label className="switch-control">
          <input
            type="checkbox"
            checked={design.frameText !== ''}
            onChange={(event) => patch({ frameText: event.target.checked ? 'SCANSIONA QUI' : '' })}
          />
          <span aria-hidden="true" />
          <b>{design.frameText === '' ? 'Disattivata' : 'Attiva'}</b>
        </label>
        {design.frameText !== '' && (
          <div className="qr-frame-fields">
            <label className="field">
              <span>Testo rapido</span>
              <select
                value={FRAME_PRESETS.includes(design.frameText) ? design.frameText : 'custom'}
                onChange={(event) =>
                  patch({
                    frameText:
                      event.target.value === 'custom' ? design.frameText : event.target.value,
                  })
                }
              >
                {FRAME_PRESETS.map((preset) => (
                  <option value={preset} key={preset}>
                    {preset}
                  </option>
                ))}
                <option value="custom">Personalizzato</option>
              </select>
            </label>
            <label className="field">
              <span>Testo della cornice</span>
              <input
                type="text"
                maxLength={40}
                value={design.frameText}
                onChange={(event) => patch({ frameText: event.target.value.toUpperCase() })}
              />
            </label>
          </div>
        )}
      </section>
    </div>
  );
}
