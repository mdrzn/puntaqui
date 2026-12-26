import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { entitlementsFor } from '@puntaqui/billing';
import sharp from 'sharp';
import { loadEnv } from '@puntaqui/config';
import { schema } from '@puntaqui/db';
import { DEFAULT_QR_DESIGN } from '@puntaqui/qr';
import { getDb } from '@/lib/db';
import { getOwnedLinkForQr } from '@/lib/qr-access';

export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 1_000_000;
const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;
  const owned = await getOwnedLinkForQr(id);
  if (owned === null) return new NextResponse('Not found', { status: 404 });
  if (!entitlementsFor(owned.planCode).qrLogo) {
    return new NextResponse('Logo unavailable', { status: 403 });
  }

  const form = await request.formData();
  const file = form.get('logo');
  if (
    !(file instanceof File) ||
    file.size === 0 ||
    file.size > MAX_UPLOAD_BYTES ||
    !ACCEPTED_TYPES.has(file.type)
  ) {
    return new NextResponse('Invalid image', { status: 400 });
  }

  let png: Buffer;
  try {
    png = await sharp(Buffer.from(await file.arrayBuffer()), {
      failOn: 'warning',
      limitInputPixels: 4_000_000,
    })
      .rotate()
      .resize(320, 320, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255, alpha: 0 },
        withoutEnlargement: true,
      })
      .png({ compressionLevel: 9, palette: true })
      .toBuffer();
  } catch {
    return new NextResponse('Invalid image', { status: 400 });
  }

  const env = loadEnv();
  const directory = join(env.uploadDirectory, 'qr-logos');
  const storageName = `${randomUUID()}.png`;
  const finalPath = join(directory, storageName);
  const temporaryPath = `${finalPath}.tmp`;
  await mkdir(directory, { recursive: true, mode: 0o750 });
  await writeFile(temporaryPath, png, { mode: 0o640, flag: 'wx' });
  await rename(temporaryPath, finalPath);

  const db = getDb();
  const previousRows = await db
    .select({ id: schema.assets.id, storageName: schema.assets.storageName })
    .from(schema.qrDesigns)
    .innerJoin(schema.assets, eq(schema.qrDesigns.logoAssetId, schema.assets.id))
    .where(eq(schema.qrDesigns.smartLinkId, id))
    .limit(1);
  const previous = previousRows[0];

  let removed = false;
  try {
    await db.transaction(async (tx) => {
      const [asset] = await tx
        .insert(schema.assets)
        .values({
          workspaceId: owned.workspaceId,
          purpose: 'qr_logo',
          originalFilename: file.name.slice(0, 180) || 'logo',
          storageName,
          mediaType: 'image/png',
          byteSize: png.byteLength,
          checksum: createHash('sha256').update(png).digest('hex'),
        })
        .returning({ id: schema.assets.id });
      if (asset === undefined) throw new Error('asset insert failed');
      await tx
        .insert(schema.qrDesigns)
        .values({ smartLinkId: id, configuration: DEFAULT_QR_DESIGN, logoAssetId: asset.id })
        .onConflictDoUpdate({
          target: schema.qrDesigns.smartLinkId,
          set: { logoAssetId: asset.id, updatedAt: new Date() },
        });
      if (previous !== undefined) {
        const deleted = await tx
          .delete(schema.assets)
          .where(
            sql`id=${previous.id} AND NOT EXISTS (SELECT 1 FROM qr_designs WHERE logo_asset_id=${previous.id})`,
          )
          .returning();
        removed = deleted.length > 0;
      }
    });
  } catch {
    await rm(finalPath, { force: true });
    return new NextResponse('Upload failed', { status: 500 });
  }

  if (removed && previous !== undefined && /^[0-9a-f-]{36}\.png$/.test(previous.storageName)) {
    await rm(join(directory, previous.storageName), { force: true });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;
  const owned = await getOwnedLinkForQr(id);
  if (owned === null) return new NextResponse('Not found', { status: 404 });
  const db = getDb();
  const rows = await db
    .select({ id: schema.assets.id, storageName: schema.assets.storageName })
    .from(schema.qrDesigns)
    .innerJoin(schema.assets, eq(schema.qrDesigns.logoAssetId, schema.assets.id))
    .where(eq(schema.qrDesigns.smartLinkId, id))
    .limit(1);
  const asset = rows[0];
  if (asset === undefined) return NextResponse.json({ ok: true });
  const removed = await db.transaction(async (tx) => {
    await tx
      .update(schema.qrDesigns)
      .set({ logoAssetId: null, updatedAt: new Date() })
      .where(eq(schema.qrDesigns.smartLinkId, id));
    return tx
      .delete(schema.assets)
      .where(
        sql`id=${asset.id} AND NOT EXISTS (SELECT 1 FROM qr_designs WHERE logo_asset_id=${asset.id})`,
      )
      .returning();
  });
  if (removed.length && /^[0-9a-f-]{36}\.png$/.test(asset.storageName)) {
    await rm(join(loadEnv().uploadDirectory, 'qr-logos', asset.storageName), { force: true });
  }
  return NextResponse.json({ ok: true });
}
