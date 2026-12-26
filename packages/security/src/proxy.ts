import { isIP } from 'node:net';

/**
 * Return only the rightmost valid address appended by the trusted local
 * reverse proxy. Leftmost client-supplied values are intentionally ignored.
 */
export function trustedClientIpFromForwardedFor(value: string | null): string | null {
  if (value === null) return null;
  const candidates = value
    .split(',')
    .map((candidate) => candidate.trim())
    .filter(Boolean);
  const apacheAppendedAddress = candidates.at(-1);
  return apacheAppendedAddress !== undefined && isIP(apacheAppendedAddress) !== 0
    ? apacheAppendedAddress
    : null;
}
