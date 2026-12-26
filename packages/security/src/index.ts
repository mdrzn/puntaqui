/** Syntactic destination-URL policy: checks that need no network access. */

import { isIP } from 'node:net';
import { checkPublicIp } from './ip-policy.js';

const MAX_URL_LENGTH = 2048;
const LOCAL_HOST_SUFFIXES = ['.localhost', '.local', '.lan', '.home', '.internal', '.localdomain'];

export type UrlCheck =
  | { ok: true; normalizedUrl: string; hostname: string }
  | {
      ok: false;
      reason: 'invalid' | 'too_long' | 'scheme' | 'credentials' | 'private_target';
    };

export function checkDestinationUrl(input: string): UrlCheck {
  if (input.length > MAX_URL_LENGTH) {
    return { ok: false, reason: 'too_long' };
  }

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'scheme' };
  }
  if (url.username !== '' || url.password !== '') {
    return { ok: false, reason: 'credentials' };
  }

  // URL already lowercases the hostname; also drop any trailing dot.
  url.hostname = url.hostname.replace(/\.$/, '');
  const hostname = url.hostname;
  if (hostname === '') {
    return { ok: false, reason: 'invalid' };
  }

  if (hostname === 'localhost' || LOCAL_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return { ok: false, reason: 'private_target' };
  }

  // URL.hostname retains brackets around IPv6 literals.
  const literal =
    hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  if (isIP(literal) !== 0 && !checkPublicIp(literal).public) {
    return { ok: false, reason: 'private_target' };
  }
  if (isIP(literal) === 0) {
    const labels = hostname.split('.');
    if (
      hostname.length > 253 ||
      labels.length < 2 ||
      labels.some(
        (label) =>
          label.length === 0 ||
          label.length > 63 ||
          !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
      )
    ) {
      return { ok: false, reason: 'invalid' };
    }
  }

  return { ok: true, normalizedUrl: url.toString(), hostname };
}
export { canonicalIpAddress, checkPublicIp } from './ip-policy.js';
export type { IpPolicyReason, IpPolicyResult } from './ip-policy.js';
export { trustedClientIpFromForwardedFor } from './proxy.js';
export {
  checkDestinationSafety,
  GoogleWebRiskProvider,
  pinnedRequester,
  systemResolver,
} from './destination-safety.js';
export type {
  AddressResolver,
  DestinationSafetyDependencies,
  DestinationSafetyResult,
  DestinationSafetyStatus,
  PinnedRequester,
  PinnedResponse,
  RedirectHop,
  ResolvedAddress,
  WebRiskDecision,
  WebRiskProvider,
} from './destination-safety.js';
