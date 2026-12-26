import { lookup as dnsLookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { checkDestinationUrl } from './index.js';
import { canonicalIpAddress, checkPublicIp } from './ip-policy.js';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_REQUEST_TIMEOUT_MS = 5_000;
const DEFAULT_TOTAL_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BODY_BYTES = 64 * 1024;

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export type AddressResolver = (hostname: string) => Promise<ResolvedAddress[]>;

export interface PinnedResponse {
  status: number;
  location: string | null;
  connectedAddress: string;
  bodyBytes: number;
}

export type PinnedRequester = (
  url: URL,
  address: ResolvedAddress,
  options: { timeoutMs: number; maxBodyBytes: number },
) => Promise<PinnedResponse>;

export interface WebRiskDecision {
  safe: boolean;
  threatTypes: string[];
  expiresAt?: Date;
}

export interface WebRiskProvider {
  checkUrl(url: string): Promise<WebRiskDecision>;
}

export interface RedirectHop {
  url: string;
  hostname: string;
  resolvedAddresses: string[];
  connectedAddress: string;
  httpStatus: number;
  location: string | null;
}

export type DestinationSafetyStatus = 'safe' | 'unsafe' | 'review_required' | 'check_failed';

export interface DestinationSafetyResult {
  status: DestinationSafetyStatus;
  reason: string | null;
  normalizedUrl: string | null;
  finalUrl: string | null;
  hostname: string | null;
  httpStatus: number | null;
  redirectChain: RedirectHop[];
  threatTypes: string[];
  providerExpiresAt: Date | null;
}

export interface DestinationSafetyDependencies {
  resolver?: AddressResolver;
  requester?: PinnedRequester;
  webRisk: WebRiskProvider;
  maxRedirects?: number;
  requestTimeoutMs?: number;
  totalTimeoutMs?: number;
  maxBodyBytes?: number;
  now?: () => number;
}

class PolicyRejection extends Error {}

function bareHostname(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
}

export const systemResolver: AddressResolver = async (hostname) => {
  const literal = bareHostname(hostname);
  const family = isIP(literal);
  if (family !== 0) return [{ address: literal, family: family as 4 | 6 }];
  const rows = await dnsLookup(hostname, { all: true, verbatim: true });
  return rows.map((row) => ({ address: row.address, family: row.family as 4 | 6 }));
};

export function createPinnedLookup(address: ResolvedAddress): LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all === true) {
      callback(null, [address]);
      return;
    }
    callback(null, address.address, address.family);
  };
}

export const pinnedRequester: PinnedRequester = (url, address, options) =>
  new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    let settled = false;
    const finishError = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const request = client.request(
      url,
      {
        method: 'GET',
        // A fresh socket is required for every pinned hop. A pooled socket can
        // belong to another validated address for the same hostname and skip
        // this request's lookup callback.
        agent: false,
        headers: {
          accept: '*/*',
          'user-agent': 'PuntaQui-Safety/1.0',
        },
        servername:
          url.protocol === 'https:' && isIP(bareHostname(url.hostname)) === 0
            ? bareHostname(url.hostname)
            : undefined,
        lookup: createPinnedLookup(address),
      },
      (response) => {
        const remote = response.socket.remoteAddress ?? '';
        if (
          !checkPublicIp(remote).public ||
          canonicalIpAddress(remote) !== canonicalIpAddress(address.address)
        ) {
          response.destroy();
          finishError(new PolicyRejection('connection_address_changed'));
          return;
        }
        let bodyBytes = 0;
        response.on('data', (chunk: Buffer) => {
          bodyBytes += chunk.length;
          if (bodyBytes > options.maxBodyBytes) {
            response.destroy();
            finishError(new PolicyRejection('response_too_large'));
          }
        });
        response.on('end', () => {
          if (settled) return;
          settled = true;
          resolve({
            status: response.statusCode ?? 0,
            location:
              typeof response.headers.location === 'string' ? response.headers.location : null,
            connectedAddress: remote,
            bodyBytes,
          });
        });
        response.on('error', finishError);
      },
    );
    request.setTimeout(options.timeoutMs, () => {
      request.destroy(new Error('request_timeout'));
    });
    request.on('error', finishError);
    request.end();
  });

function baseResult(status: DestinationSafetyStatus, reason: string): DestinationSafetyResult {
  return {
    status,
    reason,
    normalizedUrl: null,
    finalUrl: null,
    hostname: null,
    httpStatus: null,
    redirectChain: [],
    threatTypes: [],
    providerExpiresAt: null,
  };
}

function rejectPolicy(reason: string): never {
  throw new PolicyRejection(reason);
}

async function within<T>(promise: Promise<T>, timeoutMs: number, reason: string): Promise<T> {
  if (timeoutMs <= 0) throw new Error(reason);
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(reason)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function publicAddresses(
  resolver: AddressResolver,
  hostname: string,
): Promise<ResolvedAddress[]> {
  const addresses = await resolver(hostname);
  if (addresses.length === 0) throw new Error('dns_no_results');
  for (const address of addresses) {
    const result = checkPublicIp(address.address);
    if (!result.public) rejectPolicy(`non_public_address:${result.reason}`);
  }
  return addresses;
}

function webRiskExpiry(decisions: WebRiskDecision[]): Date | null {
  const expiries = decisions
    .map((decision) => decision.expiresAt)
    .filter((value): value is Date => value !== undefined && !Number.isNaN(value.getTime()));
  return expiries.length === 0
    ? null
    : new Date(Math.min(...expiries.map((expiry) => expiry.getTime())));
}

/**
 * SSRF-safe destination check. DNS results are all validated, one public
 * address is pinned into the socket lookup, and the connected peer is checked
 * again. Every redirect starts the same process from scratch.
 */
export async function checkDestinationSafety(
  input: string,
  dependencies: DestinationSafetyDependencies,
): Promise<DestinationSafetyResult> {
  const syntactic = checkDestinationUrl(input);
  if (!syntactic.ok) return baseResult('unsafe', `url_${syntactic.reason}`);

  const resolver = dependencies.resolver ?? systemResolver;
  const requester = dependencies.requester ?? pinnedRequester;
  const maxRedirects = dependencies.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const perRequestMs = dependencies.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const totalTimeoutMs = dependencies.totalTimeoutMs ?? DEFAULT_TOTAL_TIMEOUT_MS;
  const maxBodyBytes = dependencies.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const now = dependencies.now ?? Date.now;
  const deadline = now() + totalTimeoutMs;
  const chain: RedirectHop[] = [];
  const visited = new Set<string>();

  try {
    const initialRisk = await within(
      dependencies.webRisk.checkUrl(syntactic.normalizedUrl),
      deadline - now(),
      'total_timeout',
    );
    if (!initialRisk.safe) {
      return {
        ...baseResult('unsafe', 'web_risk_match'),
        normalizedUrl: syntactic.normalizedUrl,
        finalUrl: syntactic.normalizedUrl,
        hostname: syntactic.hostname,
        threatTypes: initialRisk.threatTypes,
        providerExpiresAt: initialRisk.expiresAt ?? null,
      };
    }

    let current = new URL(syntactic.normalizedUrl);
    let response: PinnedResponse | null = null;
    for (let redirects = 0; ; redirects += 1) {
      if (now() >= deadline) throw new Error('total_timeout');
      if (visited.has(current.toString())) rejectPolicy('redirect_loop');
      visited.add(current.toString());

      const hopSyntax = checkDestinationUrl(current.toString());
      if (!hopSyntax.ok) rejectPolicy(`redirect_${hopSyntax.reason}`);
      const addresses = await within(
        publicAddresses(resolver, hopSyntax.hostname),
        Math.min(perRequestMs, deadline - now()),
        'dns_timeout',
      );
      const pinned = addresses[0]!;
      response = await within(
        requester(current, pinned, {
          timeoutMs: Math.max(1, Math.min(perRequestMs, deadline - now())),
          maxBodyBytes,
        }),
        Math.min(perRequestMs, deadline - now()),
        'request_timeout',
      );
      if (!Number.isInteger(response.status) || response.status < 100 || response.status > 599) {
        rejectPolicy('invalid_http_status');
      }
      if (response.bodyBytes > maxBodyBytes) rejectPolicy('response_too_large');
      if (
        !checkPublicIp(response.connectedAddress).public ||
        canonicalIpAddress(response.connectedAddress) !== canonicalIpAddress(pinned.address)
      ) {
        rejectPolicy('connection_address_changed');
      }
      chain.push({
        url: current.toString(),
        hostname: hopSyntax.hostname,
        resolvedAddresses: addresses.map((entry) => entry.address),
        connectedAddress: response.connectedAddress,
        httpStatus: response.status,
        location: response.location,
      });

      if (!REDIRECT_STATUSES.has(response.status)) break;
      if (response.location === null) rejectPolicy('redirect_without_location');
      if (redirects >= maxRedirects) rejectPolicy('too_many_redirects');
      try {
        current = new URL(response.location, current);
      } catch {
        rejectPolicy('invalid_redirect_location');
      }
    }

    const finalUrl = current.toString();
    const finalRisk =
      finalUrl === syntactic.normalizedUrl
        ? initialRisk
        : await within(dependencies.webRisk.checkUrl(finalUrl), deadline - now(), 'total_timeout');
    if (!finalRisk.safe) {
      return {
        status: 'unsafe',
        reason: 'web_risk_match',
        normalizedUrl: syntactic.normalizedUrl,
        finalUrl,
        hostname: current.hostname,
        httpStatus: response?.status ?? null,
        redirectChain: chain,
        threatTypes: finalRisk.threatTypes,
        providerExpiresAt: finalRisk.expiresAt ?? null,
      };
    }

    const reviewRequired = chain.some((hop) => hop.hostname.includes('xn--'));
    return {
      status: reviewRequired ? 'review_required' : 'safe',
      reason: reviewRequired ? 'internationalized_hostname' : null,
      normalizedUrl: syntactic.normalizedUrl,
      finalUrl,
      hostname: current.hostname,
      httpStatus: response?.status ?? null,
      redirectChain: chain,
      threatTypes: [],
      providerExpiresAt: webRiskExpiry([initialRisk, finalRisk]),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown_failure';
    const status: DestinationSafetyStatus =
      error instanceof PolicyRejection ? 'unsafe' : 'check_failed';
    return {
      ...baseResult(status, reason),
      normalizedUrl: syntactic.normalizedUrl,
      finalUrl: chain.at(-1)?.url ?? syntactic.normalizedUrl,
      hostname: chain.at(-1)?.hostname ?? syntactic.hostname,
      httpStatus: chain.at(-1)?.httpStatus ?? null,
      redirectChain: chain,
    };
  }
}

const WEB_RISK_THREAT_TYPES = ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'] as const;

async function boundedResponseText(response: Response, maximumBytes: number): Promise<string> {
  if (response.body === null) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumBytes) throw new Error('web_risk_response_too_large');
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/** Production Lookup API adapter. An absent key is a hard failure, never safe. */
export class GoogleWebRiskProvider implements WebRiskProvider {
  constructor(
    private readonly apiKey: string | undefined,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async checkUrl(url: string): Promise<WebRiskDecision> {
    if (this.apiKey === undefined || this.apiKey === '') throw new Error('web_risk_not_configured');
    const endpoint = new URL('https://webrisk.googleapis.com/v1/uris:search');
    endpoint.searchParams.set('uri', url);
    for (const threatType of WEB_RISK_THREAT_TYPES) {
      endpoint.searchParams.append('threatTypes', threatType);
    }
    endpoint.searchParams.set('key', this.apiKey);
    const response = await this.fetcher(endpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`web_risk_http_${response.status}`);
    const contentLength = Number(response.headers.get('content-length') ?? '0');
    if (contentLength > 64 * 1024) throw new Error('web_risk_response_too_large');
    const text = await boundedResponseText(response, 64 * 1024);
    const body = JSON.parse(text || '{}') as {
      threat?: { threatTypes?: unknown; expireTime?: unknown };
    };
    const threatTypes = Array.isArray(body.threat?.threatTypes)
      ? body.threat.threatTypes.filter((value): value is string => typeof value === 'string')
      : [];
    const expireTime = body.threat?.expireTime;
    return {
      safe: threatTypes.length === 0,
      threatTypes,
      ...(typeof expireTime === 'string' && !Number.isNaN(Date.parse(expireTime))
        ? { expiresAt: new Date(expireTime) }
        : {}),
    };
  }
}
