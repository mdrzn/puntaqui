import { NextRequest, NextResponse } from 'next/server';
import { qrDesignSchema, renderQrSvg, validateQrDesign } from '@puntaqui/qr';
import { qrPayloadUrl } from '@puntaqui/db';
import { getOwnedLinkForQr } from '@/lib/qr-access';
import { loadQrLogoDataUri } from '@/lib/qr-logo';

export const dynamic = 'force-dynamic';

function integerParam(value: string | null, fallback: number): number {
  if (value === null || !/^\d+$/.test(value)) return fallback;
  return Number(value);
}

/** Live designer preview: renders the query-string design without saving. */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;
  const owned = await getOwnedLinkForQr(id);
  if (owned === null) {
    return new NextResponse('Not found', { status: 404 });
  }

  const query = request.nextUrl.searchParams;
  const frame = query.get('frame') ?? '';
  const parsed = qrDesignSchema.safeParse({
    schemaVersion: 1,
    foreground: `#${query.get('fg') ?? '151515'}`,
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

  const colors = validateQrDesign(parsed.data);
  if (!colors.ok) {
    return NextResponse.json({ reason: colors.reason }, { status: 422 });
  }

  const payload = qrPayloadUrl(owned.link.hostname, owned.link.slug);
  const svg = renderQrSvg(payload, parsed.data, await loadQrLogoDataUri(id));
  return new NextResponse(svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}
