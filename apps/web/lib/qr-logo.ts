import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { loadEnv } from '@puntaqui/config';
import { schema } from '@puntaqui/db';
import { getDb } from './db';

export async function loadQrLogoDataUri(smartLinkId: string): Promise<string | null> {
  const rows = await getDb()
    .select({ storageName: schema.assets.storageName, mediaType: schema.assets.mediaType })
    .from(schema.qrDesigns)
    .innerJoin(schema.assets, eq(schema.qrDesigns.logoAssetId, schema.assets.id))
    .where(eq(schema.qrDesigns.smartLinkId, smartLinkId))
    .limit(1);
  const asset = rows[0];
  if (asset === undefined || !/^[0-9a-f-]{36}\.png$/.test(asset.storageName)) return null;
  try {
    const bytes = await readFile(join(loadEnv().uploadDirectory, 'qr-logos', asset.storageName));
    return `data:${asset.mediaType};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function hasQrLogo(smartLinkId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: schema.qrDesigns.logoAssetId })
    .from(schema.qrDesigns)
    .where(eq(schema.qrDesigns.smartLinkId, smartLinkId))
    .limit(1);
  return rows[0]?.id !== null && rows[0]?.id !== undefined;
}
