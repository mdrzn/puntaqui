'use client';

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
  const [previewSrc, setPreviewSrc] = useState(requestedPreviewSrc);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(requestedPreviewSrc, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('preview failed');
        return response.text();
      })
      .then((svg) => {
        const nextSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        const image = new window.Image();
        image.onload = () => {
          if (!controller.signal.aborted) setPreviewSrc(nextSrc);
        };
        image.src = nextSrc;
      })
      .catch((error: unknown) => {
        if ((error as { name?: string }).name !== 'AbortError') return;
      });
    return () => controller.abort();
  }, [requestedPreviewSrc]);

  async function uploadLogo(file: File): Promise<void> {
    setLogoStatus('Caricamento...');
    const form = new FormData();
    form.set('logo', file);
    const response = await fetch(`/api/qr/${smartLinkId}/logo`, { method: 'POST', body: form });
    if (!response.ok) {
      setLogoStatus('Usa PNG, JPEG o WebP sotto 1 MB.');
      return;
    }
    setHasLogo(true);
    setLogoVersion((version) => version + 1);
    setLogoStatus('Logo aggiunto e ricodificato in modo sicuro.');
  }

  async function removeLogo(): Promise<void> {
    setLogoStatus('Rimozione...');
    const response = await fetch(`/api/qr/${smartLinkId}/logo`, { method: 'DELETE' });
    if (!response.ok) {
      setLogoStatus('Rimozione non riuscita.');
      return;
    }
    setHasLogo(false);
    setLogoVersion((version) => version + 1);
    setLogoStatus('Logo rimosso.');
  }

  return (
    <div className="qr-designer">
      <aside className="qr-studio-sidebar">
        <div className="qr-preview">
          <span className="status-chip">Anteprima</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewSrc} alt="Anteprima del QR" width={360} />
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
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file !== undefined) void uploadLogo(file);
                }}
              />
            </label>
            {hasLogo && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => void removeLogo()}
              >
                Rimuovi
              </button>
            )}
            {logoStatus !== '' && <small aria-live="polite">{logoStatus}</small>}
          </section>

          <div className="qr-save-bar">
            <p>Il design viene applicato ai prossimi download.</p>
            <button type="submit" className="btn">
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
