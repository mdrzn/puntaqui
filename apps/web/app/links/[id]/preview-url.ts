import type { QrDesignState } from '@/components/qr-design-controls';

export function previewUrl(smartLinkId: string, design: QrDesignState, logoVersion = 0) {
  return (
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
    }).toString()
  );
}
