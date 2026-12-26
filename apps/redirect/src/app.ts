import { randomBytes } from 'node:crypto';
import Fastify, { LogController, type FastifyInstance, type FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { findCompiledConfig, type Database } from '@puntaqui/db';
import { resolveSmartLink } from '@puntaqui/rules';
import type { ResolutionResult } from '@puntaqui/contracts';
import {
  classifyUserAgent,
  computeVisitorHash,
  referrerHostname,
  type ScanEvent,
} from '@puntaqui/analytics';

const SLUG_PATTERN = /^[a-z0-9-]{1,64}$/;

/**
 * Neutral page for every non-redirect outcome. Unknown, paused, unsafe and
 * unavailable links must be indistinguishable to visitors: internal rule,
 * billing or security details never leak here.
 */
const NEUTRAL_PAGE = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Link non disponibile</title>
<style>
body{font-family:system-ui,sans-serif;background:#f5f1e8;color:#151515;display:grid;place-items:center;min-height:100vh;margin:0}
main{text-align:center;padding:2rem}
h1{font-size:1.25rem}
p{color:#66645f}
</style>
</head>
<body>
<main>
<h1>Questo link non è al momento disponibile.</h1>
<p>Se pensi sia un errore, riprova più tardi.</p>
</main>
</body>
</html>
`;

/** The redirect path emits events without ever waiting on them. */
export interface RedirectEventSink {
  record(event: ScanEvent): void;
}

const noopEventSink: RedirectEventSink = { record: () => {} };

export interface BuildAppOptions {
  db: Database;
  /** Injectable clock: returns the current ISO-8601 instant. */
  now?: () => string;
  eventSink?: RedirectEventSink;
  /** Secret for the rotating visitor hash; ephemeral per process if unset. */
  ipHashSecret?: string;
  logger?: boolean;
}

function normalizeHostname(rawHost: string | undefined): string | null {
  if (rawHost === undefined || rawHost === '') return null;
  // Strip port, lowercase, drop trailing dot. IPv6 literals are not
  // legitimate redirect hosts, so bracket forms are rejected.
  const withoutPort = rawHost.split(':')[0] ?? '';
  const hostname = withoutPort.toLowerCase().replace(/\.$/, '');
  if (hostname === '' || hostname.includes('[')) return null;
  return hostname;
}

function sendNeutral(reply: FastifyReply): FastifyReply {
  return reply
    .code(404)
    .header('cache-control', 'no-store')
    .header('x-robots-tag', 'noindex, nofollow')
    .type('text/html; charset=utf-8')
    .send(NEUTRAL_PAGE);
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { db } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const eventSink = options.eventSink ?? noopEventSink;

  const ipHashSecret = options.ipHashSecret ?? randomBytes(32).toString('hex');

  const app = Fastify({
    logger:
      options.logger === true
        ? {
            level: 'info',
            base: { service: 'puntaqui-redirect' },
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.headers.user-agent',
                'req.remoteAddress',
              ],
              censor: '[redacted]',
            },
          }
        : false,
    // Apache owns bounded access logging. The hot redirect path logs only
    // startup and exceptional conditions, never full IPs or user agents.
    logController: new LogController({ disableRequestLogging: true }),
    // Only the loopback Apache hop is trusted. Fastify walks X-Forwarded-For
    // right-to-left and stops at the first untrusted address, so arbitrary
    // leftmost values supplied by a client cannot become request.ip.
    trustProxy: ['127.0.0.1', '::1'],
  });

  app.setNotFoundHandler((_request, reply) => {
    void sendNeutral(reply);
  });

  app.get('/healthz', async () => ({ status: 'ok' }));

  app.get('/readyz', async (_request, reply) => {
    try {
      await db.execute(sql`select 1`);
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  app.get('/:slug', async (request, reply) => {
    const hostname = normalizeHostname(request.headers.host);
    if (hostname === null) {
      return sendNeutral(reply);
    }

    const { slug: rawSlug } = request.params as { slug: string };
    const slug = rawSlug.toLowerCase();
    if (!SLUG_PATTERN.test(slug)) {
      return sendNeutral(reply);
    }

    const config = await findCompiledConfig(db, hostname, slug);
    if (config === null) {
      return sendNeutral(reply);
    }

    let result: ResolutionResult;
    try {
      result = resolveSmartLink(config, now());
    } catch (error) {
      request.log.error({ err: error, smartLinkId: config.smartLinkId }, 'resolution failed');
      return sendNeutral(reply);
    }

    if (result.outcome !== 'redirect') {
      return sendNeutral(reply);
    }

    // Fire-and-forget: analytics must never delay the redirect.
    try {
      const occurredAt = now();
      const userAgent = request.headers['user-agent'];
      const ua = classifyUserAgent(userAgent);
      const country = request.headers['cf-ipcountry'];
      const { src } = request.query as { src?: string };
      eventSink.record({
        smartLinkId: config.smartLinkId,
        configRevision: config.configRevision,
        destinationId: result.destinationId,
        destinationVersionId: result.destinationVersionId,
        routingRuleId: result.ruleId,
        occurredAt: new Date(occurredAt).toISOString(),
        countryCode:
          typeof country === 'string' && /^[A-Z]{2}$/i.test(country) ? country.toUpperCase() : null,
        deviceFamily: ua.deviceFamily,
        osFamily: ua.osFamily,
        browserFamily: ua.browserFamily,
        referrerHostname: referrerHostname(request.headers.referer),
        visitorHash: computeVisitorHash(request.ip, userAgent, occurredAt, ipHashSecret),
        source: src === 'qr' ? 'qr' : 'direct',
        isBot: ua.isBot,
      });
    } catch {
      // Dropped analytics are acceptable; broken redirects are not.
    }

    return reply
      .code(302)
      .header('location', result.url)
      .header('cache-control', 'no-store')
      .header('x-robots-tag', 'noindex, nofollow')
      .send();
  });

  return app;
}
