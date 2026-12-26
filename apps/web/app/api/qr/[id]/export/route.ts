import { NextRequest, NextResponse } from 'next/server';
import { renderQrPng, renderQrSvg, verifyQrDesign, verifyQrRender } from '@puntaqui/qr';
import { getQrDesign, qrPayloadUrl } from '@puntaqui/db';
import { getDb } from '@/lib/db';
import { getOwnedLinkForQr } from '@/lib/qr-access';
import { loadQrLogoDataUri } from '@/lib/qr-logo';

export const dynamic = 'force-dynamic';

const PNG_SIZES = new Set([1024, 2048, 4096]);

/** Download the saved design. Every export is decoded before it leaves. */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;
  const owned = await getOwnedLinkForQr(id);
  if (owned === null) {
    return new NextResponse('Not found', { status: 404 });
  }

  const design = await getQrDesign(
    { db: getDb(), actorUserId: owned.actorUserId },
    { workspaceId: owned.workspaceId, smartLinkId: id },
  );
  if (!design.ok) {
    return new NextResponse('Not found', { status: 404 });
  }

  const payload = qrPayloadUrl(owned.link.hostname, owned.link.slug);
  const logoDataUri = await loadQrLogoDataUri(id);
  const format = request.nextUrl.searchParams.get('format') ?? 'svg';
  const filename = `puntaqui-${owned.link.slug}`;

  if (format === 'png') {
    const size = Number(request.nextUrl.searchParams.get('size') ?? 2048);
    if (!PNG_SIZES.has(size)) {
      return new NextResponse('Invalid size', { status: 400 });
    }
    // Verified at scan resolution (see @puntaqui/qr): same vector content,
    // decoder-friendly raster size.
    if (!verifyQrDesign(payload, design.value, logoDataUri)) {
      return new NextResponse('QR verification failed', { status: 500 });
    }
    const png = renderQrPng(payload, design.value, size, logoDataUri);
    return new NextResponse(new Uint8Array(png), {
      headers: {
        'content-type': 'image/png',
        'content-disposition': `attachment; filename="${filename}-${size}px.png"`,
        'cache-control': 'no-store',
      },
    });
  }

  const svg = renderQrSvg(payload, design.value, logoDataUri);
  if (!verifyQrRender(svg, payload)) {
    return new NextResponse('QR verification failed', { status: 500 });
  }
  return new NextResponse(svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}.svg"`,
      'cache-control': 'no-store',
    },
  });
}
