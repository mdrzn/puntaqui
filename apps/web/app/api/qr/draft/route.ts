import { NextRequest, NextResponse } from 'next/server';
import {
  qrDesignSchema,
  renderQrPng,
  renderQrSvg,
  validateQrDesign,
  verifyQrRender,
} from '@puntaqui/qr';
import { loadEnv } from '@puntaqui/config';
import { checkDestinationUrl } from '@puntaqui/security';

export const dynamic = 'force-dynamic';

function integerParam(value: string | null, fallback: number): number {
  if (value === null || !/^\d+$/.test(value)) return fallback;
  return Number(value);
}

function renderResponse(
  payload: string,
  designInput: unknown,
  format: 'svg' | 'png',
  headers: Record<string, string> = {},
): NextResponse {
  if (payload.length === 0 || payload.length > 4096) {
    return new NextResponse('Invalid payload', { status: 400 });
  }
  const parsed = qrDesignSchema.safeParse(designInput);
  if (!parsed.success || !validateQrDesign(parsed.data).ok) {
    return new NextResponse('Invalid design', { status: 400 });
  }
  const svg = renderQrSvg(payload, parsed.data);
  if (!verifyQrRender(svg, payload)) {
    return new NextResponse('QR verification failed', { status: 422 });
  }
  const body = format === 'png' ? new Uint8Array(renderQrPng(payload, parsed.data, 2048)) : svg;
  return new NextResponse(body, {
    headers: {
      'content-type': format === 'png' ? 'image/png' : 'image/svg+xml; charset=utf-8',
      'cache-control': 'private, no-store',
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });
}

/** Static QR rendering uses POST so email, phone and Wi-Fi payloads never enter access logs. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return new NextResponse('Invalid JSON', { status: 400 });
  }
  if (typeof input !== 'object' || input === null) {
    return new NextResponse('Invalid request', { status: 400 });
  }
  const body = input as { payload?: unknown; format?: unknown; design?: unknown };
  if (typeof body.payload !== 'string' || (body.format !== 'svg' && body.format !== 'png')) {
    return new NextResponse('Invalid request', { status: 400 });
  }
  return renderResponse(body.payload, body.design, body.format);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const query = request.nextUrl.searchParams;
  const env = loadEnv();
  const requestedHost = query.get('host');
  const host =
    requestedHost === env.premiumRedirectHost || requestedHost === env.freeRedirectHost
      ? requestedHost
      : env.freeRedirectHost;
  const rawSlug = query.get('slug')?.toLowerCase() ?? '';
  const slug = /^[a-z0-9-]{1,64}$/.test(rawSlug) ? rawSlug : 'il-tuo-link';
  const frame = query.get('frame')?.slice(0, 40) ?? '';
  const parsed = qrDesignSchema.safeParse({
    schemaVersion: 1,
    foreground: `#${query.get('fg') ?? '071c1a'}`,
    background: `#${query.get('bg') ?? 'ffffff'}`,
    moduleShape: query.get('module') ?? 'square',
    finderShape: query.get('finder') ?? 'square',
    backgroundShape: query.get('backgroundShape') ?? 'square',
    padding: integerParam(query.get('padding'), 4),
    borderRadius: integerParam(query.get('radius'), 0),
    frameText: frame === '' ? null : frame,
  });
  if (!parsed.success) {
    return new NextResponse('Invalid design', { status: 400 });
  }

  const requestedTarget = query.get('target');
  const checkedTarget = requestedTarget === null ? null : checkDestinationUrl(requestedTarget);
  if (checkedTarget !== null && !checkedTarget.ok) {
    return new NextResponse('Invalid destination', { status: 400 });
  }

  const payload =
    checkedTarget?.ok === true ? checkedTarget.normalizedUrl : `https://${host}/${slug}?src=qr`;
  const download = query.get('download') === '1';
  const rawName = query.get('name') ?? 'qr-statico';
  const filenamePart =
    rawName
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'qr-statico';

  const format = query.get('format') ?? 'svg';
  if (format !== 'svg' && format !== 'png') {
    return new NextResponse('Invalid format', { status: 400 });
  }
  const extension = format;
  return renderResponse(payload, parsed.data, format, {
    'cache-control': checkedTarget === null ? 'public, max-age=60' : 'private, no-store',
    ...(download
      ? {
          'content-disposition': `attachment; filename="puntaqui-${filenamePart}.${extension}"`,
        }
      : {}),
  });
}
