import { describe, expect, test } from 'vitest';
import {
  DEFAULT_QR_DESIGN,
  decodePng,
  qrDesignSchema,
  renderQrPng,
  renderQrSvg,
  validateQrDesign,
  verifyQrDesign,
  verifyQrRender,
} from '../src/index';

const PAYLOAD = 'https://pqui.it/aperitivo?src=qr';
const PIXEL_LOGO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X8dfWQAAAABJRU5ErkJggg==';

describe('qrDesignSchema', () => {
  test('accepts the default design', () => {
    expect(qrDesignSchema.parse(DEFAULT_QR_DESIGN)).toEqual(DEFAULT_QR_DESIGN);
  });

  test('fills new layout defaults when reading an existing stored design', () => {
    expect(
      qrDesignSchema.parse({
        schemaVersion: 1,
        foreground: '#151515',
        background: '#ffffff',
        moduleShape: 'square',
        finderShape: 'square',
        frameText: null,
      }),
    ).toMatchObject({ backgroundShape: 'square', padding: 4, borderRadius: 0 });
  });

  test('rejects unknown module shapes and bad colors', () => {
    expect(() => qrDesignSchema.parse({ ...DEFAULT_QR_DESIGN, moduleShape: 'star' })).toThrow();
    expect(() => qrDesignSchema.parse({ ...DEFAULT_QR_DESIGN, foreground: 'red' })).toThrow();
  });
});

describe('validateQrDesign', () => {
  test('accepts high-contrast combinations', () => {
    expect(validateQrDesign(DEFAULT_QR_DESIGN)).toEqual({ ok: true });
  });

  test('rejects low-contrast combinations', () => {
    const result = validateQrDesign({
      ...DEFAULT_QR_DESIGN,
      foreground: '#bbbbbb',
      background: '#ffffff',
    });
    expect(result).toEqual({ ok: false, reason: 'low_contrast' });
  });

  test('rejects inverted (light-on-dark) codes that scanners struggle with', () => {
    const result = validateQrDesign({
      ...DEFAULT_QR_DESIGN,
      foreground: '#ffffff',
      background: '#151515',
    });
    expect(result).toEqual({ ok: false, reason: 'inverted' });
  });
});

describe('renderQrSvg', () => {
  test('produces standalone SVG with no external references', () => {
    const svg = renderQrSvg(PAYLOAD, DEFAULT_QR_DESIGN);
    expect(svg).toContain('<svg');
    expect(svg).not.toMatch(/href="http/);
    expect(svg).not.toContain('@import');
  });

  test('rasterized SVG decodes back to the payload', () => {
    const svg = renderQrSvg(PAYLOAD, DEFAULT_QR_DESIGN);
    expect(verifyQrRender(svg, PAYLOAD)).toBe(true);
  });

  test.each(['rounded', 'dots'] as const)('%s module shape still decodes', (moduleShape) => {
    const svg = renderQrSvg(PAYLOAD, { ...DEFAULT_QR_DESIGN, moduleShape });
    expect(verifyQrRender(svg, PAYLOAD)).toBe(true);
  });

  test('rounded finder shape still decodes', () => {
    const svg = renderQrSvg(PAYLOAD, { ...DEFAULT_QR_DESIGN, finderShape: 'rounded' });
    expect(verifyQrRender(svg, PAYLOAD)).toBe(true);
  });

  test('circular finders and background still decode', () => {
    const svg = renderQrSvg(PAYLOAD, {
      ...DEFAULT_QR_DESIGN,
      finderShape: 'circle',
      backgroundShape: 'circle',
      padding: 8,
    });
    expect(verifyQrRender(svg, PAYLOAD)).toBe(true);
  });

  test('a CTA frame does not break decoding', () => {
    const svg = renderQrSvg(PAYLOAD, {
      ...DEFAULT_QR_DESIGN,
      frameText: 'INQUADRA IL QR',
    });
    expect(svg).toContain('INQUADRA IL QR');
    expect(verifyQrRender(svg, PAYLOAD)).toBe(true);
  });

  test('dotted modules remain decodable when the frame is disabled at minimum margin', () => {
    const design = {
      ...DEFAULT_QR_DESIGN,
      foreground: '#071c1a',
      background: '#2effb9',
      moduleShape: 'dots' as const,
      finderShape: 'rounded' as const,
      backgroundShape: 'rounded' as const,
      padding: 4,
      borderRadius: 11,
      frameText: null,
    };
    expect(verifyQrDesign('https://puntaqui.it/', design)).toBe(true);
  });

  test('a small embedded logo uses high correction and still decodes', () => {
    const svg = renderQrSvg(PAYLOAD, DEFAULT_QR_DESIGN, PIXEL_LOGO);
    expect(svg).toContain('<image');
    expect(verifyQrRender(svg, PAYLOAD)).toBe(true);
  });

  test('custom brand colors decode', () => {
    const svg = renderQrSvg(PAYLOAD, {
      ...DEFAULT_QR_DESIGN,
      foreground: '#1b1813',
      background: '#f5f1e8',
    });
    expect(verifyQrRender(svg, PAYLOAD)).toBe(true);
  });
});

describe('renderQrPng', () => {
  test.each([256, 512, 2048])('PNG at %dpx decodes to the payload', (size) => {
    const png = renderQrPng(PAYLOAD, DEFAULT_QR_DESIGN, size);
    expect(decodePng(png)).toBe(PAYLOAD);
  });

  test('PNG dimensions match the requested size', () => {
    const png = renderQrPng(PAYLOAD, DEFAULT_QR_DESIGN, 512);
    // PNG width lives at byte offset 16 (big-endian) in the IHDR chunk.
    expect(png.readUInt32BE(16)).toBe(512);
  });
});

describe('verifyQrDesign', () => {
  test('verifies styled designs independently of export resolution', () => {
    // jsQR's fixed-block binarizer fails on dot modules at very large raster
    // sizes even though the vector content is identical, so verification runs
    // at a fixed scan-typical resolution.
    const design = {
      ...DEFAULT_QR_DESIGN,
      moduleShape: 'dots' as const,
      finderShape: 'rounded' as const,
      frameText: 'APRI IL MENU',
    };
    expect(verifyQrDesign(PAYLOAD, design)).toBe(true);
  });
});
