import { and, eq } from 'drizzle-orm';
import type { Database } from './client.js';
import { recompileSmartLink } from './repositories.js';
import {
  auditEvents,
  destinationVersions,
  destinations,
  jobs,
  redirectHosts,
  routingRules,
  smartLinks,
  users,
  workspaceMembers,
  workspaces,
} from './schema.js';

export interface SeedResult {
  workspaceId: string;
  freeHostId: string;
  premiumHostId: string;
  smartLinkId: string;
  slug: string;
}

interface SeedOptions {
  freeHostname?: string;
  premiumHostname?: string;
  /** Public destination root used by the production restaurant demonstration. */
  demoBaseUrl?: string;
  /** Deterministic database fixture only; forbidden outside NODE_ENV=test. */
  trustedTestFixture?: boolean;
}

/**
 * The restaurant demonstration from the handoff: one Smart Link whose QR
 * never changes while the destination follows the day's schedule.
 *
 * Production/demo seeding enters the normal pending queue. Integration tests
 * may request bounded trusted fixtures only while NODE_ENV=test.
 */
export async function seedRestaurantDemo(
  db: Database,
  options: SeedOptions = {},
): Promise<SeedResult> {
  const freeHostname = options.freeHostname ?? 'puntaqui.com';
  const premiumHostname = options.premiumHostname ?? 'pqui.it';
  const trustedTestFixture = options.trustedTestFixture ?? false;
  if (trustedTestFixture && process.env.NODE_ENV !== 'test') {
    throw new Error('trustedTestFixture is forbidden outside tests');
  }
  const demoBaseUrl = (
    options.demoBaseUrl ??
    (trustedTestFixture
      ? 'https://ristorante-demo.example'
      : 'https://puntaqui.it/esempio/ristorante')
  ).replace(/\/$/, '');
  const parsedDemoBase = new URL(demoBaseUrl);
  if (!['http:', 'https:'].includes(parsedDemoBase.protocol)) {
    throw new Error('seed: demoBaseUrl must use http or https');
  }
  const slug = 'aperitivo';

  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        email: 'demo@example.org',
        emailNormalized: 'demo@example.org',
        name: 'Demo PuntaQui',
        emailVerifiedAt: new Date(),
        isPlatformAdmin: true,
      })
      .onConflictDoUpdate({ target: users.email, set: { updatedAt: new Date() } })
      .returning({ id: users.id });
    if (user === undefined) throw new Error('seed: user insert failed');

    let workspace = (
      await tx.select().from(workspaces).where(eq(workspaces.ownerUserId, user.id)).limit(1)
    )[0];
    if (workspace === undefined) {
      workspace = (
        await tx
          .insert(workspaces)
          .values({ name: 'Ristorante Demo', ownerUserId: user.id, planCode: 'smart' })
          .returning()
      )[0];
      if (workspace === undefined) throw new Error('seed: workspace insert failed');
      await tx.insert(workspaceMembers).values({
        workspaceId: workspace.id,
        userId: user.id,
        role: 'owner',
      });
    }

    const upsertHost = async (hostname: string, type: string) => {
      const [host] = await tx
        .insert(redirectHosts)
        .values({ hostname, type })
        .onConflictDoUpdate({ target: redirectHosts.hostname, set: { updatedAt: new Date() } })
        .returning({ id: redirectHosts.id });
      if (host === undefined) throw new Error(`seed: host upsert failed for ${hostname}`);
      return host.id;
    };
    const freeHostId = await upsertHost(freeHostname, 'free_shared');
    const premiumHostId = await upsertHost(premiumHostname, 'premium_shared');

    const existing = (
      await tx
        .select({ id: smartLinks.id })
        .from(smartLinks)
        .where(and(eq(smartLinks.redirectHostId, premiumHostId), eq(smartLinks.slug, slug)))
        .limit(1)
    )[0];
    if (existing !== undefined) {
      return {
        workspaceId: workspace.id,
        freeHostId,
        premiumHostId,
        smartLinkId: existing.id,
        slug,
      };
    }

    const [link] = await tx
      .insert(smartLinks)
      .values({
        workspaceId: workspace.id,
        redirectHostId: premiumHostId,
        slug,
        title: 'Ristorante Demo — QR tavoli',
        timezone: 'Europe/Rome',
        status: trustedTestFixture ? 'published' : 'draft',
        publishedAt: trustedTestFixture ? new Date() : null,
      })
      .returning({ id: smartLinks.id });
    if (link === undefined) throw new Error('seed: smart link insert failed');

    const createDestination = async (label: string, path: string) => {
      const [destination] = await tx
        .insert(destinations)
        .values({ smartLinkId: link.id, label })
        .returning({ id: destinations.id });
      if (destination === undefined) throw new Error('seed: destination insert failed');
      const url = `${demoBaseUrl}/${path}`;
      const [version] = await tx
        .insert(destinationVersions)
        .values({
          destinationId: destination.id,
          originalUrl: url,
          normalizedUrl: url,
          hostname: parsedDemoBase.hostname,
          safetyStatus: trustedTestFixture ? 'safe' : 'pending',
          safetyCheckedAt: trustedTestFixture ? new Date() : null,
          safetyExpiresAt: trustedTestFixture ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null,
        })
        .returning({ id: destinationVersions.id });
      if (version === undefined) throw new Error('seed: destination version insert failed');
      await tx
        .update(destinations)
        .set({ currentVersionId: version.id })
        .where(eq(destinations.id, destination.id));
      if (!trustedTestFixture) {
        await tx.insert(jobs).values({
          type: 'destination.safety_check',
          payload: { destinationId: destination.id, destinationVersionId: version.id },
          deduplicationKey: `safety:${version.id}`,
          maxAttempts: 1,
        });
      }
      return destination.id;
    };

    const colazioneId = await createDestination('Menu colazione', 'colazione');
    const pranzoId = await createDestination('Menu pranzo', 'pranzo');
    const aperitivoId = await createDestination('Promo aperitivo', 'aperitivo');
    const cenaId = await createDestination('Menu cena', 'cena');
    const prenotaId = await createDestination('Prenota un tavolo', 'prenota');

    await tx
      .update(smartLinks)
      .set({ defaultDestinationId: prenotaId })
      .where(eq(smartLinks.id, link.id));

    const everyDay = [1, 2, 3, 4, 5, 6, 7];
    const weeklyRule = (destinationId: string, start: string, end: string) => ({
      smartLinkId: link.id,
      destinationId,
      type: 'weekly',
      priority: 10,
      configuration: {
        schemaVersion: 1,
        intervals: everyDay.map((day) => ({ day, start, end })),
      },
    });
    await tx
      .insert(routingRules)
      .values([
        weeklyRule(colazioneId, '07:00', '11:00'),
        weeklyRule(pranzoId, '11:00', '15:00'),
        weeklyRule(aperitivoId, '15:00', '18:00'),
        weeklyRule(cenaId, '18:00', '23:30'),
      ]);

    await tx.insert(auditEvents).values({
      actorType: 'system',
      actorUserId: user.id,
      workspaceId: workspace.id,
      entityType: 'smart_link',
      entityId: link.id,
      action: 'seed.restaurant_demo',
      summary: { slug, host: premiumHostname },
    });

    await recompileSmartLink(tx as unknown as Database, link.id);

    return {
      workspaceId: workspace.id,
      freeHostId,
      premiumHostId,
      smartLinkId: link.id,
      slug,
    };
  });
}
