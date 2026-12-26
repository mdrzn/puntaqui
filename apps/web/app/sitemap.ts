import type { MetadataRoute } from 'next';

import { tools } from '@/components/tool-links';
const paths = [
  ...tools.map((tool) => '/' + tool.slug),
  '',
  '/funzionalita',
  '/soluzioni',
  '/gratuito',
  '/progetto',
  '/qr-dinamici',
  '/link-brevi',
  '/programmazione-oraria',
  '/analytics',
  '/sicurezza',
  '/registrazione',
  '/segnala-abuso',
  '/termini',
  '/cookie',
  '/uso-consentito',
  '/esempio/ristorante/colazione',
  '/esempio/ristorante/pranzo',
  '/esempio/ristorante/aperitivo',
  '/esempio/ristorante/cena',
  '/esempio/ristorante/prenota',
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date('2026-12-26T00:00:00.000Z');
  return paths.map((path) => ({
    url: `https://puntaqui.it${path}`,
    lastModified,
    changeFrequency: path === '' ? 'weekly' : 'monthly',
    priority:
      path === '' ? 1 : path.startsWith('/termini') || path.startsWith('/privacy') ? 0.3 : 0.7,
  }));
}
