import { createHash } from 'node:crypto';
import { z } from 'zod';

export const DEVICE_FAMILIES = ['mobile', 'tablet', 'desktop', 'unknown'] as const;
export const SCAN_SOURCES = ['qr', 'direct', 'unknown'] as const;

/**
 * Contract for the privacy-minimized event the redirect service emits: coarse
 * families only, never a raw IP or full user-agent string.
 */
export const scanEventSchema = z.object({
  smartLinkId: z.string().uuid(),
  configRevision: z.number().int().nonnegative(),
  destinationId: z.string().uuid().nullable(),
  destinationVersionId: z.string().uuid().nullable(),
  routingRuleId: z.string().uuid().nullable(),
  occurredAt: z.string().datetime(),
  countryCode: z.string().length(2).nullable(),
  deviceFamily: z.string(),
  osFamily: z.string(),
  browserFamily: z.string(),
  referrerHostname: z.string().nullable(),
  visitorHash: z
    .string()
    .regex(/^[0-9a-f]{32}$/)
    .nullable(),
  source: z.enum(SCAN_SOURCES),
  isBot: z.boolean(),
});
export type ScanEvent = z.infer<typeof scanEventSchema>;

export interface UserAgentClassification {
  deviceFamily: 'mobile' | 'tablet' | 'desktop' | 'unknown';
  osFamily: 'ios' | 'android' | 'windows' | 'macos' | 'linux' | 'unknown';
  browserFamily: 'chrome' | 'safari' | 'firefox' | 'edge' | 'unknown';
  isBot: boolean;
}

const BOT_MARKERS = [
  'bot',
  'crawler',
  'spider',
  'curl/',
  'wget/',
  'python-requests',
  'facebookexternalhit',
  'whatsapp',
  'telegrambot',
  'slackbot',
  'headless',
  'monitor',
  'preview',
];

/**
 * Deliberately coarse: enough for a device/OS/browser breakdown, useless for
 * fingerprinting. Full user-agent strings are never persisted.
 */
export function classifyUserAgent(userAgent: string | undefined): UserAgentClassification {
  if (userAgent === undefined || userAgent.trim() === '') {
    return { deviceFamily: 'unknown', osFamily: 'unknown', browserFamily: 'unknown', isBot: false };
  }
  const ua = userAgent.toLowerCase();
  const isBot = BOT_MARKERS.some((marker) => ua.includes(marker));

  let osFamily: UserAgentClassification['osFamily'] = 'unknown';
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) osFamily = 'ios';
  else if (ua.includes('android')) osFamily = 'android';
  else if (ua.includes('windows')) osFamily = 'windows';
  else if (ua.includes('mac os x') || ua.includes('macintosh')) osFamily = 'macos';
  else if (ua.includes('linux')) osFamily = 'linux';

  let deviceFamily: UserAgentClassification['deviceFamily'] = 'unknown';
  if (ua.includes('ipad') || (ua.includes('android') && !ua.includes('mobile'))) {
    deviceFamily = 'tablet';
  } else if (ua.includes('mobile') || ua.includes('iphone')) {
    deviceFamily = 'mobile';
  } else if (osFamily === 'windows' || osFamily === 'macos' || osFamily === 'linux') {
    deviceFamily = 'desktop';
  }

  let browserFamily: UserAgentClassification['browserFamily'] = 'unknown';
  if (ua.includes('edg/') || ua.includes('edge/')) browserFamily = 'edge';
  else if (ua.includes('firefox/')) browserFamily = 'firefox';
  else if (ua.includes('chrome/') || ua.includes('crios/')) browserFamily = 'chrome';
  else if (ua.includes('safari/')) browserFamily = 'safari';

  return { deviceFamily, osFamily, browserFamily, isBot };
}

/** The product's calendar: Italian local days. */
export const ANALYTICS_TIMEZONE = 'Europe/Rome';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: ANALYTICS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** ISO `YYYY-MM-DD` of the instant in Europe/Rome. */
export function romeDay(instant: string | Date): string {
  return dayFormat.format(typeof instant === 'string' ? new Date(instant) : instant);
}

/**
 * Approximate-unique visitor key: SHA-256 of IP + user agent + the current
 * Rome day + a server secret, truncated to 128 bits. The IP is used only
 * transiently here; the hash rotates daily so visitors cannot be tracked
 * across days.
 */
export function computeVisitorHash(
  ip: string,
  userAgent: string | undefined,
  instant: string | Date,
  secret: string,
): string {
  return createHash('sha256')
    .update(`${secret}\n${romeDay(instant)}\n${ip}\n${userAgent ?? ''}`)
    .digest('hex')
    .slice(0, 32);
}

/** Hostname of the Referer header, or null when absent or unparsable. */
export function referrerHostname(referrer: string | undefined): string | null {
  if (referrer === undefined || referrer.trim() === '') return null;
  try {
    const hostname = new URL(referrer).hostname.toLowerCase();
    return hostname === '' ? null : hostname;
  } catch {
    return null;
  }
}
