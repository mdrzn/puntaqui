'use client';
import { FormActivity, useExportFeedback } from '@/components/action-feedback';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { saveQrDesignAction } from '@/app/actions';
import { QrDesignControls, type QrDesignState } from '@/components/qr-design-controls';

interface Props {
  smartLinkId: string;
  shortUrl: string;
  initialDesign: QrDesignState;
  initialHasLogo: boolean;
  customizationAllowed: boolean;
}

export function QrDesigner({
  smartLinkId,
  shortUrl,
  initialDesign,
  initialHasLogo,
  customizationAllowed,
}: Props) {
  const [design, setDesign] = useState<QrDesignState>(initialDesign);
  const [templateId, setTemplateId] = useState('custom');
  const [hasLogo, setHasLogo] = useState(initialHasLogo);
  const [logoVersion, setLogoVersion] = useState(0);
  const [logoStatus, setLogoStatus] = useState('');
  const requestedPreviewSrc = useMemo(
    () =>
      `/api/qr/${smartLinkId}/preview?` +
      new URLSearchParams({
        fg: design.foreground.slice(1),
        bg: design.background.slice(1),
        module: design.moduleShape,
        finder: design.finderShape,
        backgroundShape: design.backgroundShape,
        padding: String(design.padding),
        radius: String(design.borderRadius),
        frame: design.frameText,
        logoVersion: String(logoVersion),
      }).toString(),
    [design, logoVersion, smartLinkId],
  );
  const { feedback, complete, clear } = useExportFeedback();
  const [preview, setPreview] = useState<
    { src: string; error?: never } | { src?: never; error: string }
  >({ src: requestedPreviewSrc });
  const [logoBusy, setLogoBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function updatePreview() {
      try {
        const response = await fetch(requestedPreviewSrc, { signal });
        if (response.status === 422) {
          const { reason } = (await response.json()) as { reason: string };
          if (!signal.aborted)
            setPreview({
              error:
                reason === 'inverted'
                  ? 'Scegli un QR più scuro dello sfondo.'
                  : 'Aumenta il contrasto tra QR e sfondo.',
            });
          return;
        }
        if (!response.ok) throw new Error('preview failed');
        const svg = await response.text();
        const image = new window.Image();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await image.decode();
        if (!signal.aborted) setPreview({ src: image.src });
      } catch {
        if (!signal.aborted) setPreview({ error: 'Anteprima non disponibile. Riprova tra poco.' });
      }
    }
    void updatePreview();
    return () => controller.abort();
  }, [requestedPreviewSrc]);

  async function changeLogo(file?: File): Promise<void> {
    clear();
    setLogoBusy(true);
    setLogoStatus(file ? 'Caricamento…' : 'Rimozione…');
    try {
      const body = new FormData();
      if (file) body.set('logo', file);
      const response = await fetch(
        `/api/qr/${smartLinkId}/logo`,
        file ? { method: 'POST', body } : { method: 'DELETE' },
      );
      if (!response.ok) {
        setLogoStatus(file ? 'Usa PNG, JPEG o WebP sotto 1 MB.' : 'Rimozione non riuscita.');
        return;
      }
      setHasLogo(Boolean(file));
      setLogoVersion((version) => version + 1);
      setLogoStatus(file ? 'Logo aggiunto e ricodificato in modo sicuro.' : 'Logo rimosso.');
      complete(file ? 'Logo aggiunto' : 'Logo rimosso');
    } catch {
      setLogoStatus('Connessione interrotta. Riprova.');
    } finally {
      setLogoBusy(false);
    }
  }

  return (
    <div className="qr-designer">
      {feedback}
      <aside className="qr-studio-sidebar">
        <div className="qr-preview">
          <span className="status-chip">Anteprima</span>
          {preview.error ? (
            <p role="alert">{preview.error}</p>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.src} alt="Anteprima del QR" width={360} />
          )}
        </div>
        <div className="qr-encoded-url">
          <span>Indirizzo codificato</span>
          <strong className="num">{shortUrl}</strong>
        </div>
        <div className="qr-download-panel">
          <strong>File per la stampa</strong>
          <p>Salva le modifiche prima di esportare.</p>
          <div className="actions-row">
            <a className="btn btn-ghost" href={`/api/qr/${smartLinkId}/export?format=svg`}>
              Scarica SVG
            </a>
            <a
              className="btn btn-ghost"
              href={`/api/qr/${smartLinkId}/export?format=png&size=2048`}
            >
              PNG 2048px
            </a>
          </div>
        </div>
      </aside>
      {customizationAllowed ? (
        <form action={saveQrDesignAction} className="qr-controls">
          <FormActivity label="Salvo il QR…" />
          <input type="hidden" name="smartLinkId" value={smartLinkId} />
          <input type="hidden" name="returnSection" value="qr" />
          <input type="hidden" name="foreground" value={design.foreground} />
          <input type="hidden" name="background" value={design.background} />
          <input type="hidden" name="moduleShape" value={design.moduleShape} />
          <input type="hidden" name="finderShape" value={design.finderShape} />
          <input type="hidden" name="backgroundShape" value={design.backgroundShape} />
          <input type="hidden" name="padding" value={design.padding} />
          <input type="hidden" name="borderRadius" value={design.borderRadius} />
          <input type="hidden" name="framePreset" value="custom" />
          <input type="hidden" name="frameCustom" value={design.frameText} />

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

          <section className="qr-logo-control">
            <div>
              <strong>Logo al centro</strong>
              <p>
                PNG, JPEG o WebP sotto 1 MB. L&rsquo;immagine viene ricodificata e il QR usa
                correzione alta.
              </p>
            </div>
            <label className="btn btn-ghost btn-small">
              {hasLogo ? 'Sostituisci logo' : 'Scegli logo'}
              <input
                type="file"
                disabled={logoBusy}
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file !== undefined) void changeLogo(file);
                }}
              />
            </label>
            {hasLogo && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={logoBusy}
                onClick={() => void changeLogo()}
              >
                Rimuovi
              </button>
            )}
            {logoStatus !== '' && (
              <small aria-live={feedback ? 'off' : 'polite'}>{logoStatus}</small>
            )}
          </section>

          <div className="qr-save-bar">
            <p>Il design viene applicato ai prossimi download.</p>
            <button type="submit" className="btn" disabled={logoBusy || Boolean(preview.error)}>
              Salva design
            </button>
          </div>
        </form>
      ) : (
        <section className="qr-controls feature-lock">
          <div>
            <strong>Personalizzazione QR</strong>
            <p>Colori, forme, cornice e logo sono inclusi gratuitamente.</p>
          </div>
          <Link href="/gratuito" className="btn btn-ghost">
            Funzioni e limiti
          </Link>
        </section>
      )}
    </div>
  );
}
