import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { loadEnv } from '@puntaqui/config';
import { validateSlug } from '@puntaqui/contracts';
import { schema } from '@puntaqui/db';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const slug = request.nextUrl.searchParams.get('slug')?.trim().toLowerCase() ?? '';
  const validation = validateSlug(slug);
  if (!validation.ok) {
    return NextResponse.json(
      { available: false, reason: validation.reason },
      { headers: { 'cache-control': 'no-store' } },
    );
  }

  const env = loadEnv();
  const db = getDb();
  const [host] = await db
    .select({ id: schema.redirectHosts.id })
    .from(schema.redirectHosts)
    .where(eq(schema.redirectHosts.hostname, env.freeRedirectHost))
    .limit(1);
  if (host === undefined) {
    return NextResponse.json(
      { available: false, reason: 'unavailable' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }

  const [taken] = await db
    .select({ id: schema.smartLinks.id })
    .from(schema.smartLinks)
    .where(and(eq(schema.smartLinks.redirectHostId, host.id), eq(schema.smartLinks.slug, slug)))
    .limit(1);

  return NextResponse.json(
    taken === undefined ? { available: true } : { available: false, reason: 'taken' },
    { headers: { 'cache-control': 'no-store' } },
  );
}
