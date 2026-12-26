import jsQRImport from 'jsqr';

// jsqr ships a UMD bundle: under Node's CJS interop the function sits on
// `.default`, under esbuild-style interop it is the import itself.
type JsQrFn = (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null;
const jsQR: JsQrFn = ((jsQRImport as unknown as { default?: unknown }).default ??
  jsQRImport) as JsQrFn;
import QRCode from 'qrcode';
import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);

/**
 * Versioned QR visual configuration. Stored as JSON on `qr_designs`; exports
 * are re-rendered from it on demand (the PNG is never the source of truth).
 */
export const qrDesignSchema = z.object({
  schemaVersion: z.literal(1),
  foreground: hexColor,
  background: hexColor,
  moduleShape: z.enum(['square', 'rounded', 'dots']),
  finderShape: z.enum(['square', 'rounded', 'circle']),
  backgroundShape: z.enum(['square', 'rounded', 'circle']).default('square'),
  padding: z.number().int().min(4).max(12).default(4),
  borderRadius: z.number().int().min(0).max(12).default(0),
  frameText: z.string().trim().min(1).max(40).nullable(),
});
export type QrDesign = z.infer<typeof qrDesignSchema>;

export const DEFAULT_QR_DESIGN: QrDesign = {
  schemaVersion: 1,
  foreground: '#151515',
  background: '#ffffff',
  moduleShape: 'square',
  finderShape: 'square',
  backgroundShape: 'square',
  padding: 4,
  borderRadius: 0,
  frameText: null,
};

export const QR_FRAME_PRESETS = [
  'INQUADRA IL QR',
  'APRI IL MENU',
  'SCOPRI DI PIÙ',
  'PRENOTA ORA',
] as const;

/** Quiet zone in modules, per spec minimum. */
const MIN_QUIET_ZONE = 4;
const FRAME_HEIGHT = 4;
/** WCAG-style contrast ratio floor for reliable camera scanning. */
const MIN_CONTRAST_RATIO = 3;

// --- design validation --------------------------------------------------------

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const [r, g, b] = channels;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export type QrDesignValidation = { ok: true } | { ok: false; reason: 'low_contrast' | 'inverted' };

export function validateQrDesign(design: QrDesign): QrDesignValidation {
  const fg = relativeLuminance(design.foreground);
  const bg = relativeLuminance(design.background);
  // Cameras expect dark modules on a light background; inverted codes fail on
  // many readers even when the contrast is numerically fine.
  if (fg >= bg) {
    return { ok: false, reason: 'inverted' };
  }
  const ratio = (bg + 0.05) / (fg + 0.05);
  if (ratio < MIN_CONTRAST_RATIO) {
    return { ok: false, reason: 'low_contrast' };
  }
  return { ok: true };
}

// --- rendering ------------------------------------------------------------------

interface Matrix {
  size: number;
  isDark: (row: number, col: number) => boolean;
}

function createMatrix(payload: string, hasLogo = false): Matrix {
  const code = QRCode.create(payload, { errorCorrectionLevel: hasLogo ? 'H' : 'M' });
  const { size, data } = code.modules as unknown as { size: number; data: Uint8Array };
  return {
    size,
    isDark: (row, col) => data[row * size + col] === 1,
  };
}

function inFinder(row: number, col: number, size: number): boolean {
  return (row < 7 && col < 7) || (row < 7 && col >= size - 7) || (row >= size - 7 && col < 7);
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderModules(matrix: Matrix, design: QrDesign): string {
  const parts: string[] = [];
  const squarePath: string[] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (!matrix.isDark(row, col) || inFinder(row, col, matrix.size)) continue;
      const x = design.padding + col;
      const y = design.padding + row;
      if (design.moduleShape === 'square') {
        squarePath.push(`M${x} ${y}h1v1h-1z`);
      } else if (design.moduleShape === 'rounded') {
        parts.push(`<rect x="${x}" y="${y}" width="1" height="1" rx="0.32"/>`);
      } else {
        // Near-full radius: enough dark coverage for binarizing decoders
        // while still reading visually as dots.
        parts.push(`<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.48"/>`);
      }
    }
  }
  if (squarePath.length > 0) {
    parts.push(`<path d="${squarePath.join('')}"/>`);
  }
  return parts.join('');
}

function renderFinder(originX: number, originY: number, design: QrDesign): string {
  const rx = (rounded: number, circle: number) => {
    if (design.finderShape === 'circle') return circle;
    return design.finderShape === 'rounded' ? rounded : 0;
  };
  return [
    `<rect x="${originX}" y="${originY}" width="7" height="7" rx="${rx(2.1, 3.5)}" fill="${design.foreground}"/>`,
    `<rect x="${originX + 1}" y="${originY + 1}" width="5" height="5" rx="${rx(1.4, 2.5)}" fill="${design.background}"/>`,
    `<rect x="${originX + 2}" y="${originY + 2}" width="3" height="3" rx="${rx(0.8, 1.5)}" fill="${design.foreground}"/>`,
  ].join('');
}

function renderBackground(side: number, height: number, design: QrDesign): string {
  const radius =
    design.backgroundShape === 'circle'
      ? Math.min(side, height) / 2
      : design.backgroundShape === 'rounded'
        ? Math.max(2, design.borderRadius)
        : design.borderRadius;
  if (radius === 0) {
    return `<rect width="${side}" height="${height}" fill="${design.background}"/>`;
  }
  // Keep the canvas opaque so verification and downstream print software do
  // not interpret transparent corners as dark pixels.
  return (
    `<rect width="${side}" height="${height}" fill="#ffffff"/>` +
    `<rect width="${side}" height="${height}" rx="${Math.min(radius, Math.min(side, height) / 2)}" fill="${design.background}"/>`
  );
}

/**
 * Standalone SVG: inline colors only, no external fonts, images or CSS
 * imports. Coordinates are in module units; consumers scale via width/height.
 */
export function renderQrSvg(
  payload: string,
  design: QrDesign,
  logoDataUri?: string | null,
): string {
  const hasLogo = logoDataUri !== undefined && logoDataUri !== null && logoDataUri !== '';
  const matrix = createMatrix(payload, hasLogo);
  const quietZone = Math.max(
    MIN_QUIET_ZONE,
    design.padding,
    design.moduleShape === 'dots' ? MIN_QUIET_ZONE + 1 : MIN_QUIET_ZONE,
  );
  const positionedDesign =
    quietZone === design.padding ? design : { ...design, padding: quietZone };
  const side = matrix.size + quietZone * 2;
  const height = design.frameText !== null ? side + FRAME_HEIGHT : side;
  const finderFar = quietZone + matrix.size - 7;

  const frame =
    design.frameText === null
      ? ''
      : `<text x="${side / 2}" y="${side + FRAME_HEIGHT / 2 + 0.9}" text-anchor="middle" ` +
        `font-family="sans-serif" font-weight="bold" font-size="2.4" letter-spacing="0.2" ` +
        `fill="${design.foreground}">${escapeXml(design.frameText)}</text>`;
  const logo = (() => {
    if (!hasLogo) return '';
    const imageSize = matrix.size * 0.14;
    const padding = 0.8;
    const plateSize = imageSize + padding * 2;
    const plateX = (side - plateSize) / 2;
    const plateY = (side - plateSize) / 2;
    return (
      `<rect x="${plateX}" y="${plateY}" width="${plateSize}" height="${plateSize}" rx="1.2" fill="${design.background}"/>` +
      `<image href="${escapeXml(logoDataUri!)}" x="${plateX + padding}" y="${plateY + padding}" width="${imageSize}" height="${imageSize}" preserveAspectRatio="xMidYMid meet"/>`
    );
  })();

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${height}" ` +
    `shape-rendering="geometricPrecision" role="img" aria-label="QR code">` +
    renderBackground(side, height, design) +
    `<g fill="${design.foreground}">${renderModules(matrix, positionedDesign)}</g>` +
    renderFinder(quietZone, quietZone, design) +
    renderFinder(finderFar, quietZone, design) +
    renderFinder(quietZone, finderFar, design) +
    logo +
    frame +
    `</svg>`
  );
}

export { jsQR as decodePixels };
