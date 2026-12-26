/**
 * Slug policy for redirect hosts. Callers pass the canonical lowercase form;
 * anything else is a format error. This static list is the MVP baseline —
 * pattern/risk-based review is planned on top of it (see handoff §13).
 */

// Lowercase ASCII letters, digits, hyphens; no leading/trailing hyphen; max 64.
const SLUG_FORMAT = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

/** System and product routes that must never become user slugs. */
const RESERVED_SLUGS = new Set([
  'admin',
  'login',
  'logout',
  'signin',
  'signup',
  'registrazione',
  'accedi',
  'account',
  'api',
  'app',
  'dashboard',
  'support',
  'supporto',
  'help',
  'aiuto',
  'billing',
  'fatturazione',
  'verify',
  'verifica',
  'preview',
  'anteprima',
  'abuse',
  'segnala',
  'healthz',
  'readyz',
  'status',
  'www',
  'mail',
  'ftp',
  'terms',
  'termini',
  'privacy',
  'cookie',
  'legal',
  'puntaqui',
  'pqui',
]);

/**
 * Impersonation-prone terms matched per hyphen-separated token (plus
 * whole-slug equality), so ordinary words that merely contain a brand —
 * "posteggio", "appledistrict" — stay allowed.
 */
const IMPERSONATION_TOKENS = new Set([
  'paypal',
  'poste',
  'posteitaliane',
  'postepay',
  'amazon',
  'google',
  'gmail',
  'microsoft',
  'apple',
  'icloud',
  'facebook',
  'instagram',
  'whatsapp',
  'inps',
  'agenziaentrate',
  'intesa',
  'intesasanpaolo',
  'unicredit',
  'bancoposta',
  'nexi',
  'satispay',
  'spid',
]);

export type SlugValidation = { ok: true } | { ok: false; reason: 'format' | 'reserved' };

export function validateSlug(slug: string): SlugValidation {
  if (!SLUG_FORMAT.test(slug)) {
    return { ok: false, reason: 'format' };
  }
  if (RESERVED_SLUGS.has(slug)) {
    return { ok: false, reason: 'reserved' };
  }
  const tokens = slug.split('-');
  const collapsed = slug.replaceAll('-', '');
  if (
    tokens.some((token) => IMPERSONATION_TOKENS.has(token)) ||
    IMPERSONATION_TOKENS.has(collapsed)
  ) {
    return { ok: false, reason: 'reserved' };
  }
  return { ok: true };
}
