import { renderQrSvg, type QrDesign } from './browser.js';
export * from './browser.js';
import { Resvg } from '@resvg/resvg-js';
import { decodePixels as jsQR } from './browser.js';
import { PNG } from 'pngjs';
export function rasterizeSvg(svg: string, widthPx: number): Buffer {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: widthPx } });
  return Buffer.from(resvg.render().asPng());
}

export function renderQrPng(
  payload: string,
  design: QrDesign,
  widthPx: number,
  logoDataUri?: string | null,
): Buffer {
  return rasterizeSvg(renderQrSvg(payload, design, logoDataUri), widthPx);
}

// --- decode verification -----------------------------------------------------------

export function decodePng(png: Buffer): string | null {
  const image = PNG.sync.read(png);
  const result = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
  return result?.data ?? null;
}

/**
 * Every export must decode back to its payload before it may be downloaded.
 * Verification rasterizes at several scan-typical resolutions. The QR content
 * is scale-invariant, while jsQR's fixed-block binarizer can miss dotted modules
 * at one pixel alignment and decode the same vector at adjacent resolutions.
 * Requiring two successful samples avoids accepting a one-off decode.
 */
const VERIFY_RASTER_WIDTHS = [448, 512, 576] as const;

export function verifyQrRender(svg: string, payload: string): boolean {
  try {
    let successfulSamples = 0;
    for (const width of VERIFY_RASTER_WIDTHS) {
      if (decodePng(rasterizeSvg(svg, width)) === payload) successfulSamples += 1;
      if (successfulSamples >= 2) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Convenience: render + verify a payload/design pair. */
export function verifyQrDesign(
  payload: string,
  design: QrDesign,
  logoDataUri?: string | null,
): boolean {
  return verifyQrRender(renderQrSvg(payload, design, logoDataUri), payload);
}
