import { decodePixels, qrDesignSchema, renderQrSvg, validateQrDesign } from '@puntaqui/qr/browser';
import type { QrDesignState } from '@/components/qr-design-controls';

export class QrColorError extends Error {}

export function staticSvg(payload: string, design: QrDesignState) {
  const parsed = qrDesignSchema.parse({
    ...design,
    schemaVersion: 1,
    frameText: design.frameText || null,
  });
  const colors = validateQrDesign(parsed);
  if (!colors.ok) {
    throw new QrColorError(
      colors.reason === 'inverted'
        ? 'Scegli un QR più scuro dello sfondo.'
        : 'Aumenta il contrasto tra QR e sfondo.',
    );
  }
  return renderQrSvg(payload, parsed);
}
export function imageUrl(svg: string) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export async function staticFile(payload: string, design: QrDesignState, format: 'png' | 'svg') {
  const svg = staticSvg(payload, design);
  const image = new Image();
  image.src = imageUrl(svg);
  await image.decode();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas non disponibile');
  const bounds = new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('svg')!.viewBox
    .baseVal;
  function draw(width: number) {
    canvas.width = width;
    canvas.height = Math.round((width * bounds.height) / bounds.width);
    context!.drawImage(image, 0, 0, width, canvas.height);
  }
  let valid = 0;
  for (const width of [448, 512, 576, 1024]) {
    draw(width);
    if (
      decodePixels(context.getImageData(0, 0, width, canvas.height).data, width, canvas.height)
        ?.data === payload
    )
      valid++;
    if (valid === 2) break;
  }
  if (valid < 2) throw new Error('QR illeggibile');
  if (format === 'svg') return new Blob([svg], { type: 'image/svg+xml' });
  draw(2048);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG non disponibile'))),
      'image/png',
    ),
  );
}

export function downloadBlob(blob: Blob, name: string) {
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
}
