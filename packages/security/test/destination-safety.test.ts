import { EventEmitter } from 'node:events';
import http from 'node:http';
import { Readable } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import {
  checkDestinationSafety,
  createPinnedLookup,
  GoogleWebRiskProvider,
  type AddressResolver,
  type PinnedRequester,
  type WebRiskProvider,
} from '../src/destination-safety';

const PUBLIC = { address: '8.8.8.8', family: 4 as const };
const safeWebRisk: WebRiskProvider = {
  checkUrl: vi.fn(() => Promise.resolve({ safe: true, threatTypes: [] })),
};

function resolver(addresses = [PUBLIC]): AddressResolver {
  return vi.fn(() => Promise.resolve(addresses));
}

function requester(response: Partial<Awaited<ReturnType<PinnedRequester>>> = {}): PinnedRequester {
  return vi.fn((_url, pinned) =>
    Promise.resolve({
      status: 200,
      location: null,
      connectedAddress: pinned.address,
      bodyBytes: 10,
      ...response,
    }),
  );
}

describe('pinned DNS lookup', () => {
  test('returns an array when Node requests all addresses', async () => {
    const lookup = createPinnedLookup(PUBLIC);
    const result = await new Promise<unknown>((resolve, reject) => {
      lookup('example.com', { all: true }, (error, addresses) => {
        if (error) reject(error);
        else resolve(addresses);
      });
    });
    expect(result).toEqual([PUBLIC]);
  });

  test('returns one address and family for the legacy callback form', async () => {
    const lookup = createPinnedLookup(PUBLIC);
    const result = await new Promise<unknown>((resolve, reject) => {
      lookup('example.com', { all: false }, (error, address, family) => {
        if (error) reject(error);
        else resolve({ address, family });
      });
    });
    expect(result).toEqual(PUBLIC);
  });
});

describe('destination safety pipeline', () => {
  test('checks an ordinary public destination and pins a validated address', async () => {
    const request = requester();
    const result = await checkDestinationSafety('https://example.com/menu', {
      resolver: resolver(),
      requester: request,
      webRisk: safeWebRisk,
    });
    expect(result).toMatchObject({ status: 'safe', finalUrl: 'https://example.com/menu' });
    expect(request).toHaveBeenCalledWith(expect.any(URL), PUBLIC, expect.any(Object));
  });

  test.each(['http://localhost/x', 'http://printer.local/x', 'http://127.0.0.1/x'])(
    'rejects local destination %s',
    async (url) => {
      expect(await checkDestinationSafety(url, { webRisk: safeWebRisk })).toMatchObject({
        status: 'unsafe',
      });
    },
  );

  test('rejects a hostname if any DNS answer is non-public', async () => {
    const result = await checkDestinationSafety('https://example.com/', {
      resolver: resolver([PUBLIC, { address: '10.0.0.4', family: 4 }]),
      requester: requester(),
      webRisk: safeWebRisk,
    });
    expect(result).toMatchObject({ status: 'unsafe', reason: 'non_public_address:private' });
  });

  test('accepts public IPv4 and IPv6 answers', async () => {
    for (const address of ['1.1.1.1', '2606:4700:4700::1111']) {
      const family = address.includes(':') ? 6 : 4;
      const result = await checkDestinationSafety('https://example.com/', {
        resolver: resolver([{ address, family: family as 4 | 6 }]),
        requester: requester(),
        webRisk: safeWebRisk,
      });
      expect(result.status).toBe('safe');
    }
  });

  test.each(['::ffff:10.0.0.1', '::ffff:192.0.2.1'])(
    'rejects mapped non-public IPv6 %s',
    async (address) => {
      const result = await checkDestinationSafety('https://example.com/', {
        resolver: resolver([{ address, family: 6 }]),
        requester: requester(),
        webRisk: safeWebRisk,
      });
      expect(result.status).toBe('unsafe');
    },
  );

  test('rejects a connection-time address change (DNS rebinding defense)', async () => {
    const result = await checkDestinationSafety('https://example.com/', {
      resolver: resolver(),
      requester: requester({ connectedAddress: '10.0.0.8' }),
      webRisk: safeWebRisk,
    });
    expect(result).toMatchObject({ status: 'unsafe', reason: 'connection_address_changed' });
  });

  test('re-resolves and rejects a redirect into a private address', async () => {
    const result = await checkDestinationSafety('https://example.com/', {
      resolver: resolver(),
      requester: vi.fn().mockResolvedValueOnce({
        status: 302,
        location: 'http://10.0.0.2/internal',
        connectedAddress: PUBLIC.address,
        bodyBytes: 0,
      }),
      webRisk: safeWebRisk,
    });
    expect(result).toMatchObject({ status: 'unsafe', reason: 'redirect_private_target' });
  });

  test('rejects redirect loops', async () => {
    const result = await checkDestinationSafety('https://example.com/a', {
      resolver: resolver(),
      requester: requester({ status: 302, location: '/a' }),
      webRisk: safeWebRisk,
    });
    expect(result).toMatchObject({ status: 'unsafe', reason: 'redirect_loop' });
  });

  test('rejects an excessive redirect chain', async () => {
    let hop = 0;
    const result = await checkDestinationSafety('https://example.com/0', {
      resolver: resolver(),
      requester: vi.fn((_url, pinned) =>
        Promise.resolve({
          status: 302,
          location: `/${++hop}`,
          connectedAddress: pinned.address,
          bodyBytes: 0,
        }),
      ),
      webRisk: safeWebRisk,
      maxRedirects: 2,
    });
    expect(result).toMatchObject({ status: 'unsafe', reason: 'too_many_redirects' });
  });

  test('fails closed on request timeout or provider outage', async () => {
    const timeout = await checkDestinationSafety('https://example.com/', {
      resolver: resolver(),
      requester: vi.fn(() => Promise.reject(new Error('request_timeout'))),
      webRisk: safeWebRisk,
    });
    expect(timeout).toMatchObject({ status: 'check_failed', reason: 'request_timeout' });

    const outage = await checkDestinationSafety('https://example.com/', {
      webRisk: { checkUrl: () => Promise.reject(new Error('web_risk_unavailable')) },
    });
    expect(outage).toMatchObject({ status: 'check_failed', reason: 'web_risk_unavailable' });
  });

  test.each([200, 302, 404])('stops at the headers of a large HTTP %i response', async (status) => {
    const response = Object.assign(Readable.from([Buffer.alloc(70_000)]), {
      statusCode: status,
      headers: { 'content-length': '70000', location: status === 302 ? '/menu' : undefined },
      socket: { remoteAddress: PUBLIC.address },
    });
    const request = vi.spyOn(http, 'request').mockImplementation((...args) => {
      const callback = args.at(-1) as (res: typeof response) => void;
      return Object.assign(new EventEmitter(), {
        setTimeout: vi.fn(),
        end: () => callback(response),
      }) as unknown as http.ClientRequest;
    });
    try {
      const result = await checkDestinationSafety('http://example.com/promo', {
        resolver: resolver(),
        webRisk: safeWebRisk,
        maxRedirects: 0,
      });
      expect(response.destroyed).toBe(true);
      expect(response.readableDidRead).toBe(false);
      expect(result.httpStatus).toBe(status);
      if (status === 302) {
        expect(result.reason).toBe('too_many_redirects');
        expect(result.redirectChain[0]?.location).toBe('/menu');
      } else {
        expect(result.status).toBe('safe');
      }
    } finally {
      request.mockRestore();
    }
  });

  test('rejects a custom requester that exceeds the body budget', async () => {
    const result = await checkDestinationSafety('https://example.com/', {
      resolver: resolver(),
      requester: requester({ bodyBytes: 65_537 }),
      webRisk: safeWebRisk,
      maxBodyBytes: 65_536,
    });
    expect(result).toMatchObject({ status: 'unsafe', reason: 'response_too_large' });
  });

  test('blocks an unsafe initial or final Web Risk result', async () => {
    const initial = await checkDestinationSafety('https://bad.example/', {
      webRisk: {
        checkUrl: () => Promise.resolve({ safe: false, threatTypes: ['MALWARE'] }),
      },
    });
    expect(initial).toMatchObject({ status: 'unsafe', threatTypes: ['MALWARE'] });

    const risk = vi
      .fn()
      .mockResolvedValueOnce({ safe: true, threatTypes: [] })
      .mockResolvedValueOnce({ safe: false, threatTypes: ['SOCIAL_ENGINEERING'] });
    const final = await checkDestinationSafety('https://example.com/start', {
      resolver: resolver(),
      requester: vi
        .fn()
        .mockResolvedValueOnce({
          status: 302,
          location: 'https://other.example/end',
          connectedAddress: PUBLIC.address,
          bodyBytes: 0,
        })
        .mockResolvedValueOnce({
          status: 200,
          location: null,
          connectedAddress: PUBLIC.address,
          bodyBytes: 10,
        }),
      webRisk: { checkUrl: risk },
    });
    expect(final).toMatchObject({
      status: 'unsafe',
      finalUrl: 'https://other.example/end',
      threatTypes: ['SOCIAL_ENGINEERING'],
    });
  });

  test('routes punycode hostnames to manual review', async () => {
    const result = await checkDestinationSafety('https://xn--bcher-kva.example/', {
      resolver: resolver(),
      requester: requester(),
      webRisk: safeWebRisk,
    });
    expect(result).toMatchObject({ status: 'review_required' });
  });
});

describe('Google Web Risk Lookup adapter', () => {
  test('calls the official lookup endpoint and treats an empty response as safe', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })));
    const provider = new GoogleWebRiskProvider('secret-test-key', fetcher);
    await expect(provider.checkUrl('https://example.com/')).resolves.toEqual({
      safe: true,
      threatTypes: [],
    });
    const endpoint = new URL(String(fetcher.mock.calls[0]![0]));
    expect(`${endpoint.origin}${endpoint.pathname}`).toBe(
      'https://webrisk.googleapis.com/v1/uris:search',
    );
    expect(endpoint.searchParams.get('uri')).toBe('https://example.com/');
    expect(endpoint.searchParams.getAll('threatTypes')).toContain('MALWARE');
  });

  test('returns threat matches and fails closed without configuration', async () => {
    const provider = new GoogleWebRiskProvider(
      'key',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              threat: {
                threatTypes: ['SOCIAL_ENGINEERING'],
                expireTime: '2026-08-19T00:00:00Z',
              },
            }),
            { status: 200 },
          ),
        ),
      ),
    );
    await expect(provider.checkUrl('https://bad.example/')).resolves.toMatchObject({
      safe: false,
      threatTypes: ['SOCIAL_ENGINEERING'],
      expiresAt: new Date('2026-08-19T00:00:00Z'),
    });
    await expect(
      new GoogleWebRiskProvider(undefined).checkUrl('https://example.com/'),
    ).rejects.toThrow('web_risk_not_configured');
  });
});
