import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { createDatabase, recompileSmartLink, schema, type DatabaseHandle } from '@puntaqui/db';
import { issueEmailVerificationToken } from '@puntaqui/auth';
import { decodePng, rasterizeSvg } from '@puntaqui/qr';
import { E2E_FOREIGN, E2E_USER } from './fixtures';

let database: DatabaseHandle;
const TEST_LOGO = rasterizeSvg(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#ef2b27"/><circle cx="32" cy="32" r="15" fill="#ffffff"/></svg>',
  64,
);

test.beforeAll(() => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl === '') throw new Error('TEST_DATABASE_URL missing');
  database = createDatabase(databaseUrl, { max: 2 });
});

test.afterAll(async () => {
  await database.close();
});

async function approveCurrentDestinations(smartLinkId: string): Promise<void> {
  const rows = await database.db
    .select({ versionId: schema.destinations.currentVersionId })
    .from(schema.destinations)
    .where(eq(schema.destinations.smartLinkId, smartLinkId));
  const versionIds = rows.flatMap((row) => (row.versionId === null ? [] : [row.versionId]));
  await database.db
    .update(schema.destinationVersions)
    .set({
      safetyStatus: 'safe',
      safetyCheckedAt: new Date(),
      safetyExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    })
    .where(inArray(schema.destinationVersions.id, versionIds));
  await recompileSmartLink(database.db, smartLinkId);
}

async function addAnalyticsFixtures(smartLinkId: string): Promise<void> {
  const destinations = await database.db
    .select({ id: schema.destinations.id })
    .from(schema.destinations)
    .where(eq(schema.destinations.smartLinkId, smartLinkId));
  const primaryDestination = destinations[0]?.id;
  const secondaryDestination = destinations[1]?.id ?? primaryDestination;
  if (primaryDestination === undefined) throw new Error('Analytics fixture needs a destination');

  const day = 24 * 60 * 60 * 1000;
  const fixtures = [
    { age: 0, source: 'qr', device: 'mobile', destinationId: primaryDestination, hash: '1' },
    { age: 0, source: 'qr', device: 'mobile', destinationId: primaryDestination, hash: '2' },
    { age: 1, source: 'direct', device: 'desktop', destinationId: secondaryDestination, hash: '3' },
    { age: 2, source: 'qr', device: 'tablet', destinationId: primaryDestination, hash: '4' },
    { age: 2, source: 'qr', device: 'mobile', destinationId: primaryDestination, hash: '5' },
    { age: 5, source: 'direct', device: 'desktop', destinationId: secondaryDestination, hash: '6' },
    { age: 9, source: 'qr', device: 'mobile', destinationId: primaryDestination, hash: '7' },
    {
      age: 12,
      source: 'direct',
      device: 'desktop',
      destinationId: secondaryDestination,
      hash: '8',
    },
    { age: 45, source: 'qr', device: 'mobile', destinationId: primaryDestination, hash: '9' },
  ] as const;

  await database.db.insert(schema.scanEvents).values(
    fixtures.map((fixture) => ({
      smartLinkId,
      destinationId: fixture.destinationId,
      occurredAt: new Date(Date.now() - fixture.age * day),
      deviceFamily: fixture.device,
      osFamily: 'unknown',
      browserFamily: 'unknown',
      source: fixture.source,
      isBot: false,
      visitorHash: fixture.hash.repeat(32),
    })),
  );
}

async function login(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(E2E_USER.email);
  await page.getByLabel('Password').fill(E2E_USER.password);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function expectNoHorizontalPageOverflow(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(1);
}

test.describe.serial('production browser workflow', () => {
  let smartLinkId = '';

  test('web liveness and database readiness are healthy and uncacheable', async ({ request }) => {
    const health = await request.get('/healthz');
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });
    expect(health.headers()['cache-control']).toContain('no-store');
    const readiness = await request.get('/readyz');
    expect(readiness.status()).toBe(200);
    expect(await readiness.json()).toEqual({ status: 'ready' });
    expect(readiness.headers()['cache-control']).toContain('no-store');
  });

  test('the canonical and alternative homepages remain independently available', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Stampa il QR/i })).toBeVisible();
    await expect(page.getByRole('table', { name: /Confronto tra QR statico/i })).toBeVisible();

    await page.goto('/index2');
    await expect(page.getByRole('heading', { name: /Dai valore a ogni scansione/i })).toBeVisible();
    await expect(page.getByRole('img', { name: /QR stampati in un ristorante/i })).toBeVisible();

    const schedulePanel = await page.locator('.v2-schedule-panel').boundingBox();
    const scheduleQr = await page.locator('.v2-schedule-qr').boundingBox();
    expect(schedulePanel).not.toBeNull();
    expect(scheduleQr).not.toBeNull();
    expect(scheduleQr!.x).toBeGreaterThanOrEqual(schedulePanel!.x);
    expect(scheduleQr!.x + scheduleQr!.width).toBeLessThanOrEqual(
      schedulePanel!.x + schedulePanel!.width + 1,
    );
  });

  test('the hybrid homepage keeps its comparison and schedule demonstration readable', async ({
    page,
  }) => {
    await page.goto('/index3');
    await expect(page.getByRole('heading', { name: /Stampa il QR/i })).toBeVisible();
    await expect(page.getByRole('table', { name: /Confronto tra QR statico/i })).toBeVisible();

    const scheduleSection = await page.locator('.v3-schedule-section').boundingBox();
    const schedulePanel = await page.locator('.v3-schedule-panel').boundingBox();
    expect(scheduleSection).not.toBeNull();
    expect(schedulePanel).not.toBeNull();
    const sectionCenter = scheduleSection!.x + scheduleSection!.width / 2;
    const panelCenter = schedulePanel!.x + schedulePanel!.width / 2;
    expect(Math.abs(sectionCenter - panelCenter)).toBeLessThanOrEqual(1);
  });

  test('anonymous dashboard access redirects to login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('public page layouts stay compact and fit desktop and mobile', async ({ page }) => {
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const path of [
        '/',
        '/analytics',
        '/funzionalita',
        '/programmazione-oraria',
        '/qr-dinamici',
        '/link-brevi',
        '/sicurezza',
        '/gratuito',
        '/progetto',
        '/privacy',
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width + 1,
        );
        if (path === '/analytics') {
          const heading = await page.locator('.page-hero h1').boundingBox();
          expect(heading!.y).toBeLessThan(200);
          if (width === 1440) {
            expect(heading!.height).toBeLessThan(80);
            await page.screenshot({ path: '/tmp/puntaqui-analytics-layout.png', fullPage: true });
          }
        }
        if (path === '/' && width === 1440) {
          await page.screenshot({ path: '/tmp/puntaqui-home-layout.png', fullPage: true });
          const panel = page.locator('.v3-schedule-panel');
          expect((await panel.boundingBox())!.height).toBeLessThan(350);
          await page
            .locator('.v3-schedule-section')
            .screenshot({ path: '/tmp/puntaqui-schedule-layout.png' });
        }
      }
    }
  });

  test('free service pages replace pricing and display their headings', async ({ page }) => {
    await page.goto('/prezzi');
    await expect(page).toHaveURL(/\/gratuito$/);
    await expect(
      page.getByRole('heading', { name: 'Tutte le funzioni, senza abbonamento.' }),
    ).toBeVisible();
    await expect(page.locator('#gratuito dd')).toHaveText(['250', '20', '90']);
    await page.goto('/progetto');
    await expect(page.getByRole('heading', { name: 'Come è costruito' })).toBeVisible();
    for (const path of [
      '/privacy',
      '/termini',
      '/uso-consentito',
      '/segnala-abuso',
      '/sicurezza',
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
  });

  test('invalid login fails with a generic error', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('unknown@example.test');
    await page.getByLabel('Password').fill('definitely-wrong');
    await page.getByRole('button', { name: 'Accedi' }).click();
    await expect(page).toHaveURL(/\/login\?errore=credenziali$/);
    await expect(page.getByText('Email o password non corretti.')).toBeVisible();
  });

  test('valid invited-user login survives navigation and logout invalidates access', async ({
    page,
  }) => {
    await login(page);
    await expect(page.getByRole('heading', { name: 'I miei link' })).toBeVisible();
    await page.getByRole('link', { name: 'Nuovo QR dinamico' }).click();
    await expect(page.getByRole('heading', { name: 'Crea un nuovo QR' })).toBeVisible();
    for (const model of ['evento', 'ristorante']) {
      await page.goto('/links/new?modello=' + model);
      const urls = page.locator('main input[type=url]');
      await expect(urls).toHaveCount(3);
      expect(await urls.evaluateAll((els) => els.map((el) => el.getAttribute('name')))).toEqual([
        'firstUrl',
        'secondUrl',
        'destinationUrl',
      ]);
      await expect(page.locator('input[type=datetime-local]')).toHaveCount(
        model === 'evento' ? 2 : 0,
      );
    }

    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'I miei link' })).toBeVisible();
    await page.getByRole('button', { name: 'Esci' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('platform administration requires the explicit admin flag', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/dashboard$/);

    await database.db
      .update(schema.users)
      .set({ isPlatformAdmin: true })
      .where(eq(schema.users.id, E2E_USER.id));
    try {
      await page.goto('/admin');
      await expect(page.getByRole('heading', { name: 'Operazioni piattaforma' })).toBeVisible();
      await page.locator('summary').filter({ hasText: 'Web Risk' }).click();
      await expect(page.getByText(/Ricontrolli: 0 \/ 60000 tentativi/)).toBeVisible();
      await page.getByLabel(/Cerca utenti/).fill(E2E_USER.email);
      await page.getByRole('button', { name: 'Cerca' }).click();
      await expect(page.getByText(E2E_USER.email, { exact: true }).first()).toBeVisible();
    } finally {
      await database.db
        .update(schema.users)
        .set({ isPlatformAdmin: false })
        .where(eq(schema.users.id, E2E_USER.id));
    }
  });

  test('cross-workspace Smart Link access is denied', async ({ page }) => {
    await login(page);
    const response = await page.goto(`/links/${E2E_FOREIGN.smartLinkId}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  });

  test('creates a Smart Link', async ({ page }) => {
    await login(page);
    await page.goto('/links/new');
    await page.getByLabel('Nome del QR').fill('Browser Test Link');
    await page.getByLabel('URL breve').fill('browser-test-link');
    await page.getByLabel('Etichetta della destinazione').fill('Menu principale');
    await page.getByLabel('URL di destinazione').fill('https://example.com/menu');
    await page.getByRole('button', { name: 'Salva il QR' }).click();
    await expect(page).toHaveURL(/\/links\/[0-9a-f-]+$/);
    smartLinkId = new URL(page.url()).pathname.split('/').at(-1) ?? '';
    expect(smartLinkId).not.toBe('');
    await expect(page.getByRole('heading', { name: 'Browser Test Link' })).toBeVisible();
    await expect(page.getByText('Bozza', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Apri il link' })).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Controlla le destinazioni', exact: true }),
    ).toBeVisible();
    await page
      .locator('.workspace-tabs')
      .getByRole('link', { name: /Destinazioni/ })
      .click();
    await expect(page.getByText('In verifica', { exact: true })).toBeVisible();
    // The network/provider pipeline is deterministically mocked at its own
    // boundary tests. Browser tests approve the fixture explicitly; product
    // code never has a test-mode allow-all path.
    await approveCurrentDestinations(smartLinkId);
    await page.reload();
    await expect(page.getByText('Verificata', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pubblica', exact: true })).toBeVisible();
  });

  test('edits the Smart Link title and timezone', async ({ page }) => {
    await login(page);
    await page.goto(`/links/${smartLinkId}?sezione=impostazioni`);
    const settings = page.locator('section[aria-labelledby="settings-heading"]');
    await settings.getByLabel('Titolo').fill('Browser Test Link aggiornato');
    await settings.getByLabel('Fuso orario').selectOption('Europe/Paris');
    await settings.getByRole('button', { name: 'Salva impostazioni' }).click();
    await expect(page.getByRole('heading', { name: 'Browser Test Link aggiornato' })).toBeVisible();
    await expect(settings.getByLabel('Fuso orario')).toHaveValue('Europe/Paris');
  });

  test('publishes, pauses, and resumes the Smart Link', async ({ page }) => {
    await login(page);
    await page.goto(`/links/${smartLinkId}?sezione=impostazioni`);
    await page.getByRole('button', { name: 'Pubblica' }).click();
    await expect(page.locator('.tag')).toHaveText('Attivo');
    await page.getByRole('button', { name: 'Metti in pausa' }).click();
    await expect(page.locator('.tag')).toHaveText('In pausa');
    await page.locator('.workspace-tabs').getByRole('link', { name: 'Panoramica' }).click();
    await expect(page.getByText('QR in pausa', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Apri il link' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Riattiva' }).click();
    await expect(page.locator('.tag')).toHaveText('Attivo');
  });

  test('changes a destination URL and adds a second destination', async ({ page }) => {
    await login(page);
    await page.goto(`/links/${smartLinkId}?sezione=destinazioni`);
    const destinations = page.locator('section[aria-labelledby="destinations-heading"]');
    const firstDestination = destinations.locator('[data-destination-id]').first();
    await firstDestination.locator('input[name="url"]').fill('https://example.org/menu-v2');
    const updateResponse = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url() === page.url(),
    );
    await firstDestination.getByRole('button', { name: 'Aggiorna URL' }).click();
    await updateResponse;
    await expect(
      destinations.locator('[data-destination-id]').first().locator('input[name="url"]'),
    ).toHaveValue('https://example.org/menu-v2');
    await expect(destinations.getByText('In verifica', { exact: true })).toBeVisible();
    await approveCurrentDestinations(smartLinkId);
    await page.reload();

    await destinations.getByText('Aggiungi destinazione').click();
    await destinations.getByLabel('Etichetta', { exact: true }).fill('Menu cena');
    await destinations
      .getByLabel('URL', { exact: true })
      .last()
      .fill('https://example.net/dinner/menu-speciale-del-ristorante');
    await destinations.getByRole('button', { name: 'Aggiungi' }).click();
    await expect(destinations.getByText('Menu cena', { exact: true })).toBeVisible();
    await approveCurrentDestinations(smartLinkId);
    await page.reload();

    let dinner = destinations.locator('[data-destination-id]').filter({ hasText: 'Menu cena' });
    await dinner.locator('summary').click();
    await dinner.getByLabel('Etichetta destinazione').fill('Menu cena rinominato');
    await dinner.getByRole('button', { name: 'Salva destinazione' }).click();
    dinner = destinations
      .locator('[data-destination-id]')
      .filter({ hasText: 'Menu cena rinominato' });
    if (!(await dinner.evaluate((element) => (element as HTMLDetailsElement).open))) {
      await dinner.locator('summary').click();
    }
    await dinner.getByRole('button', { name: 'Rendi predefinita' }).click();
    await expect(dinner.getByText('predefinita')).toBeVisible();

    const original = destinations
      .locator('[data-destination-id]')
      .filter({ hasText: 'Menu principale' });
    if (!(await original.evaluate((element) => (element as HTMLDetailsElement).open))) {
      await original.locator('summary').click();
    }
    await original.getByLabel('Stato destinazione').selectOption('false');
    await original.getByRole('button', { name: 'Salva destinazione' }).click();
    await expect(original.getByLabel('Stato destinazione')).toHaveValue('false');
  });

  test('adds and uses a weekly schedule', async ({ page }) => {
    await login(page);
    await page.goto(`/links/${smartLinkId}?sezione=programmazione`);
    const schedule = page.locator('section[aria-labelledby="schedule-heading"]');
    await schedule.getByRole('button', { name: '+ Fascia settimanale' }).click();
    await schedule.getByLabel('Destinazione').selectOption({ label: 'Menu cena rinominato' });
    await schedule.getByLabel('Dalle').fill('00:00');
    await schedule.getByLabel('Alle (esclusa)').fill('23:59');
    await schedule.getByText('Prova la programmazione').click();
    await expect(schedule.getByLabel('Data da provare')).toBeVisible();
    await page.setViewportSize({ width: 320, height: 780 });
    const result = schedule.locator('.schedule-tester-result');
    await expect(result).toContainText('menu-speciale-del-ristorante');
    expect(await result.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(
      1,
    );
    await expect(schedule.getByText('Modifiche da salvare')).toBeVisible();
    await schedule.getByRole('button', { name: 'Salva programmazione' }).click();
    await expect(schedule.getByText('Nessuna modifica')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(schedule.getByLabel('Regola da modificare')).toBeVisible();
    await expect(schedule.getByLabel('Destinazione')).toHaveValue(/.+/);
    await expect(schedule.getByLabel('Destinazione').locator('option:checked')).toHaveText(
      'Menu cena rinominato',
    );
  });

  test('manages the current destination and saved QR from the overview', async ({
    page,
    context,
  }) => {
    await login(page);
    await page.goto(`/links/${smartLinkId}`);
    await test.step('set a temporary destination and restore the schedule', async () => {
      const trigger = page.getByRole('button', { name: 'Cambia pagina' });
      await trigger.click();
      const override = page.getByRole('dialog', { name: 'Cambio temporaneo' });
      await override.getByLabel('Destinazione').selectOption({ label: 'Menu cena rinominato' });
      await override.getByLabel('Durata').selectOption('manual');
      await override.getByRole('button', { name: 'Applica il cambio' }).click();
      await expect(page.locator('.temporary-active')).toContainText('Menu cena rinominato');
      await page.getByRole('button', { name: 'Ripristina gli orari' }).click();
      await expect(trigger).toBeVisible();
    });
    await test.step('copy the link, check layout and download the saved QR', async () => {
      await context.grantPermissions(['clipboard-write', 'clipboard-read']);
      await expect(page.getByRole('heading', { name: 'Destinazione attuale' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Panoramica' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Copia link' }).click();
      await expect(page.getByText('Copiato', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        'https://pqui.it/browser-test-link',
      );
      await page.getByRole('button', { name: 'Duplica QR' }).click();
      const dialog = page.getByRole('dialog', { name: 'Duplica QR' });
      await expect(dialog.getByLabel('Nuovo indirizzo breve')).toHaveValue(
        'browser-test-link-copia',
      );
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await expect(page.getByRole('button', { name: 'Duplica QR' })).toBeFocused();
      const qr = page.getByRole('img', { name: 'Anteprima del QR salvato' });
      await expect
        .poll(() => qr.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
      for (const width of [1366, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await expectNoHorizontalPageOverflow(page);
        const h = await page.locator('#overview-heading').boundingBox();
        expect(h!.y).toBeLessThan(width === 1366 ? 300 : 430);
      }
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('link', { name: 'Scarica PNG' }).click(),
      ]);
      expect(decodePng(await readFile(await download.path()))).toBe(
        'https://pqui.it/browser-test-link?src=qr',
      );
      await page.locator('.workspace-tabs').getByRole('link', { name: 'Statistiche' }).click();
      await expect(page).toHaveURL(/\/stats$/);
      await expect(page.locator('.workspace-tabs [aria-current]')).toHaveText('Statistiche');
    });
  });

  test('renders QR exports and the analytics workspace', async ({ page }) => {
    await login(page);
    await page.goto(`/links/${smartLinkId}?sezione=qr`);
    const preview = page.getByRole('img', { name: 'Anteprima del QR' });
    await expect(preview).toBeVisible();
    await expect
      .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);

    const foreground = page.getByLabel('Codice colore del QR');
    const original = await foreground.inputValue();
    await foreground.fill('#DDDDDD');
    await expect(page.locator('.qr-preview').getByRole('alert')).toContainText('contrasto');
    await expect(preview).toHaveCount(0);
    await foreground.fill(original);
    await expect(preview).toBeVisible();

    const svg = await page.request.get(`/api/qr/${smartLinkId}/export?format=svg`);
    expect(svg.status()).toBe(200);
    expect(svg.headers()['content-type']).toContain('image/svg+xml');
    expect(await svg.text()).toContain('<svg');

    const png = await page.request.get(`/api/qr/${smartLinkId}/export?format=png&size=2048`);
    expect(png.status()).toBe(200);
    expect(png.headers()['content-type']).toContain('image/png');
    expect((await png.body()).subarray(1, 4).toString()).toBe('PNG');

    await page.locator('.qr-logo-control input[type="file"]').setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: TEST_LOGO,
    });
    await expect(page.getByText('Logo aggiunto e ricodificato in modo sicuro.')).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const logoBox = page.locator('.qr-logo-control');
      await expect(logoBox.getByRole('button', { name: 'Rimuovi' })).toBeVisible();
      expect(
        await logoBox.evaluate((box) => {
          const bounds = box.getBoundingClientRect();
          return Array.from(box.querySelectorAll('.btn')).every((el) => {
            const rect = el.getBoundingClientRect();
            return (
              rect.left >= bounds.left &&
              rect.right <= bounds.right &&
              rect.right <= window.innerWidth
            );
          });
        }),
      ).toBe(true);
    }
    const brandedSvg = await page.request.get(`/api/qr/${smartLinkId}/export?format=svg`);
    const brandedSvgBody = await brandedSvg.text();
    expect(brandedSvg.status()).toBe(200);
    expect(brandedSvgBody).toContain('<image');
    expect(decodePng(rasterizeSvg(brandedSvgBody, 512))).toBe(
      'https://pqui.it/browser-test-link?src=qr',
    );
    await page.setViewportSize({ width: 390, height: 844 });
    for (const section of ['panoramica', 'destinazioni', 'programmazione', 'qr', 'impostazioni']) {
      await page.goto(`/links/${smartLinkId}?sezione=${section}`);
      await expect(page.locator('.workspace-tabs')).toBeVisible();
      expect(
        await page.locator('.workspace-tabs').evaluate((nav) => nav.scrollWidth - nav.clientWidth),
      ).toBeLessThanOrEqual(1);
      await expectNoHorizontalPageOverflow(page);
    }

    await page.goto('/dashboard');
    const search = page.getByRole('searchbox', { name: 'Cerca nei miei link' });
    await search.fill('browser-test-link');
    await expect(page.locator('.board-row')).toHaveCount(1);
    await search.fill('xxxxx-nessun-link');
    await page.getByRole('button', { name: 'Azzera filtri' }).click();
    await expect(page.locator('.board-row').first()).toBeVisible();
    await addAnalyticsFixtures(smartLinkId);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`/links/${smartLinkId}/stats?periodo=7`);
    await expect(page.getByRole('heading', { name: 'Statistiche', exact: true })).toBeVisible();
    await expect(page.locator('.analytics-kpi-primary strong')).toHaveText('6');
    await expect(
      page.getByRole('img', { name: 'Scansioni giornaliere negli ultimi 7 giorni' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Destinazioni servite' })).toBeVisible();
    await page.getByRole('link', { name: '90 giorni' }).click();
    await expect(page).toHaveURL(new RegExp(`/links/${smartLinkId}/stats\\?periodo=90$`));
    await expect(page.locator('.analytics-kpi-primary strong')).toHaveText('9');
    await expectNoHorizontalPageOverflow(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.locator('.period-switcher')).toBeVisible();
    await expectNoHorizontalPageOverflow(page);
  });

  test('creates direct email and Wi-Fi QR payloads without offering a Smart redirect', async ({
    page,
  }) => {
    await page.goto('/links/new');
    const preview = page.getByRole('img', { name: 'Anteprima del QR in creazione' });
    await expect(preview).toBeVisible();
    await expect
      .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'Scarica il QR' })).toBeDisabled();

    const initialPreviewSource = await preview.getAttribute('src');
    await page.getByText('Altre opzioni', { exact: true }).click();
    await page.getByRole('button', { name: 'Moduli a punti' }).click();
    await page.getByLabel('Scegli il colore dello sfondo').fill('#2effb9');
    await page.locator('.switch-control').click();
    await expect(page.getByRole('checkbox', { name: 'Attiva' })).toBeChecked();
    await page.locator('.switch-control').click();
    await expect(page.getByRole('checkbox', { name: 'Disattivata' })).not.toBeChecked();
    await expect
      .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await expect.poll(() => preview.getAttribute('src')).not.toBe(initialPreviewSource);

    await page.locator('.destination-picker-trigger').click();
    await page.getByRole('option', { name: /Email/ }).click();
    await page.getByLabel('Indirizzo email').fill('prenotazioni@example.com');
    await page.getByLabel('Oggetto (facoltativo)').fill('Prenotazione');
    await expect(page.getByRole('button', { name: 'Scarica il QR' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Crea un QR dinamico' })).toHaveCount(0);
    await expect(page.getByText('Questo QR resta statico.')).toBeVisible();

    await page.locator('.destination-picker-trigger').click();
    await page.getByRole('option', { name: /Rete Wi-Fi/ }).click();
    await page.getByLabel('Nome della rete').fill('PuntaQui Ospiti');
    await page.getByLabel('Password', { exact: true }).fill('password-di-prova');
    await page.getByLabel('Formato di download').selectOption('svg');
    await expect(page.getByRole('button', { name: 'Scarica il QR' })).toBeEnabled();
    await expect(preview).toBeVisible();
    await expect
      .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('an anonymous visitor downloads a static QR and creates a different Smart QR after signup', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Crea un QR statico/ }).click();
    await expect(page).toHaveURL(/\/links\/new$/);
    await expect(page.getByRole('heading', { name: 'Crea un nuovo QR' })).toBeVisible();

    await page.getByLabel('URL di destinazione').fill('https://example.com/anonymous');
    const downloadButton = page.getByRole('button', { name: 'Scarica il QR' });
    const format = page.getByLabel('Formato di download');
    await expect(downloadButton).toBeVisible();
    await expect(format).toHaveValue('png');
    const [png] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
    expect(decodePng(await readFile(await png.path()))).toBe('https://example.com/anonymous');
    await format.selectOption('svg');
    const [svgFile] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
    const staticSvg = await readFile(await svgFile.path(), 'utf8');
    expect(decodePng(rasterizeSvg(staticSvg, 512))).toBe('https://example.com/anonymous');

    const linksBeforeSignup = await database.db
      .select({ id: schema.smartLinks.id })
      .from(schema.smartLinks)
      .where(eq(schema.smartLinks.slug, 'anon-flow-test'));
    expect(linksBeforeSignup).toHaveLength(0);

    await page.getByRole('button', { name: 'Crea un QR dinamico' }).click();
    await expect(page.getByText('QR nuovo', { exact: true })).toBeVisible();
    await page.getByLabel('URL breve').fill('anon-flow-test');
    await expect(page.getByText('URL disponibile.')).toBeVisible();
    await page.getByRole('button', { name: 'Continua con account gratuito' }).click();
    await expect(page).toHaveURL(/\/registrazione\?draft=1$/);
    await expect(page.getByRole('heading', { name: /Salva il tuo QR dinamico/ })).toBeVisible();
    await expect(page.getByText(/Il QR statico già scaricato resta statico/)).toBeVisible();

    await page.getByLabel('Nome').fill('Nuovo Utente');
    await page.getByLabel('Email').fill('self-signup@example.test');
    await page.locator('input[name="password"]').fill('SelfService!12345');
    await page.getByLabel('Ripeti la password').fill('SelfService!12345');
    await page.getByLabel('Attività (facoltativo)').fill('Attività di prova');
    await page.getByRole('button', { name: 'Crea account e QR dinamico' }).click();

    await expect(page).toHaveURL(/\/verifica-email\?stato=configurazione&draft=1$/);
    const [createdAccount] = await database.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.emailNormalized, 'self-signup@example.test'));
    expect(createdAccount).toBeDefined();
    const verification = await issueEmailVerificationToken(database.db, createdAccount!.id);
    await page.goto(`/verifica-email?token=${encodeURIComponent(verification.token)}&draft=1`);
    await page.getByRole('button', { name: 'Verifica indirizzo email' }).click();

    await expect(page).toHaveURL(/\/links\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { name: 'QR example.com' })).toBeVisible();
    await expect(page.getByText('pqui.it/anon-flow-test', { exact: false }).first()).toBeVisible();

    const createdId = page.url().split('/').at(-1);
    expect(createdId).toBeTruthy();
    const smartResponse = await page.request.get(`/api/qr/${createdId}/export?format=svg`);
    expect(smartResponse.status()).toBe(200);
    const smartSvg = await smartResponse.text();
    expect(decodePng(rasterizeSvg(smartSvg, 512))).toBe('https://pqui.it/anon-flow-test?src=qr');
    expect(smartSvg).not.toBe(staticSvg);

    const [account] = await database.db
      .select({ emailVerifiedAt: schema.users.emailVerifiedAt })
      .from(schema.users)
      .where(eq(schema.users.emailNormalized, 'self-signup@example.test'));
    expect(account?.emailVerifiedAt).not.toBeNull();

    await page.goto('/dashboard');
    await expect(
      page.getByText('Tutte le funzioni sono gratuite.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Funzioni e limiti di utilizzo' })).toBeVisible();
  });

  test('accepts a public abuse report', async ({ page }) => {
    await page.goto('/segnala-abuso');
    await page.getByLabel('Link segnalato').fill('pqui.it/browser-test-link');
    await page.getByLabel('Motivo').selectOption('phishing');
    await page.getByLabel('Dettagli (facoltativo)').fill('Browser regression report');
    await page.getByRole('button', { name: 'Invia la segnalazione' }).click();
    await expect(page).toHaveURL(/\/segnala-abuso\?ok=1$/);
    await expect(page.getByText(/Segnalazione ricevuta/)).toBeVisible();
  });

  test('shows the public transparency page without opening the destination', async ({ page }) => {
    await page.goto('/verifica/pqui.it/browser-test-link');
    await expect(page.getByRole('heading', { name: 'pqui.it/browser-test-link' })).toBeVisible();
    await expect(page.getByText('example.net', { exact: true })).toBeVisible();
  });

  test('rate-limits repeated public abuse reports', async ({ page }) => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await page.goto('/segnala-abuso');
      await page.getByLabel('Link segnalato').fill(`pqui.it/rate-${attempt}`);
      await page.getByLabel('Motivo').selectOption('spam');
      await page.getByRole('button', { name: 'Invia la segnalazione' }).click();
    }
    await expect(page).toHaveURL(/\/segnala-abuso\?errore=limite$/);
    await expect(page.getByText(/troppe segnalazioni/i)).toBeVisible();
  });

  test('rate-limits login by account and trusted client identity', async ({ page }) => {
    for (let attempt = 0; attempt < 11; attempt += 1) {
      await page.goto('/login');
      await page.getByLabel('Email').fill('rate-login@example.test');
      await page.getByLabel('Password').fill('not-the-password');
      await page.getByRole('button', { name: 'Accedi' }).click();
    }
    await expect(page).toHaveURL(/\/login\?errore=limite$/);
    await expect(page.getByText(/Troppi tentativi/)).toBeVisible();
  });
});

test('static tools generate locally and open the expected chat or contact', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/qr/draft') || req.postData()?.includes('local-test'))
      requests.push(req.url());
  });
  for (const type of ['whatsapp', 'biglietto-da-visita']) {
    await page.goto('/qr-code-' + type);

    if (type === 'whatsapp') {
      await page.getByLabel('Numero di telefono').fill('+39 3331234567');
      await page.getByLabel('Messaggio (facoltativo)').fill('local-test');
    } else {
      await page.getByLabel('Nome completo').fill('local-test');
      await page.getByLabel('Email del contatto').fill('demo@example.test');
    }
    await page.getByLabel('Formato di download').selectOption('svg');
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Scarica il QR' }).click(),
    ]);
    const data = decodePng(rasterizeSvg(await readFile(await file.path(), 'utf8'), 512));
    expect(data).toContain(
      type === 'whatsapp' ? 'https://wa.me/393331234567?text=local-test' : 'FN:local-test',
    );
  }
  expect(requests).toEqual([]);
});

test('exports multiple static QR codes locally', async ({ page }) => {
  await page.goto('/links/new');
  await page.locator('#csv summary').click();
  await page.locator('#csv input').setInputFiles({
    name: 'links.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('nome,url\nprima,https://example.com/a\nseconda,https://example.com/b'),
  });
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('Scarica ZIP').click(),
  ]);
  const { unzipSync } = await import('fflate');
  const files = unzipSync(await readFile(await file.path()));
  expect(Object.keys(files)).toEqual(['1-prima.svg', '2-seconda.svg']);
  expect(decodePng(rasterizeSvg(new TextDecoder().decode(files['2-seconda.svg']), 512))).toBe(
    'https://example.com/b',
  );
});

test('the legacy restaurant promo URL opens the aperitivo demo', async ({ request }) => {
  const promo = await request.get('/esempio/ristorante/promo', { maxRedirects: 0 });
  expect(promo.status()).toBe(307);
  const target = new URL(promo.headers().location!, promo.url());
  expect(target.origin).toBe(new URL(promo.url()).origin);
  expect(target.pathname).toBe('/esempio/ristorante/aperitivo');
  const menu = await request.get(target.href, { maxRedirects: 0 });
  expect(menu.status()).toBe(200);
  expect(await menu.text()).toContain('Spritz della casa');
});

test('restaurant demo connects every hour to its menu and the same QR', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '08:30', exact: true }).first().click();
  await page.locator('#example').click();
  const qr = page.getByRole('link', { name: 'Apri la destinazione attuale' });
  await expect(qr).toBeVisible();
  const original = await qr.innerHTML();
  for (const hour of ['08:30', '12:30', '17:30', '20:30', '23:45']) {
    await page.getByRole('link', { name: new RegExp('^' + hour) }).click();
    await expect(page.locator('h1')).toContainText(hour);
    await expect(page.locator('article li')).toHaveCount(3);
    expect(await qr.innerHTML()).toBe(original);
    await expectNoHorizontalPageOverflow(page);
  }
  await page.getByText('Usa il modello Ristorante').click();
  await expect(page.locator('main h1')).toContainText('ristorante');
  await page.locator('main').getByText('Registrati gratis').click();
  await expect(page).toHaveURL(/modello=ristorante/);
});

test('mobile Wi-Fi editor keeps credentials local and exports a readable QR', async ({ page }) => {
  const leaks: string[] = [];
  page.on('request', (req) => {
    if (req.url().startsWith('http') && (req.url() + req.postData()).includes('wifi-local-test'))
      leaks.push(req.url());
  });
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/qr-code-wifi');
  await expect(page.getByRole('heading', { name: 'Condividi il Wi-Fi' })).toBeVisible();
  const password = page.getByLabel('Password', { exact: true });
  await page.getByLabel('Nome della rete').fill('Ospiti');
  await expect(password).toHaveAttribute('type', 'password');
  await password.fill('wifi-local-test');
  await page.getByRole('button', { name: 'Mostra password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Nascondi password' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByText('Altre opzioni', { exact: true }).click();
  await page.getByLabel('Rete nascosta').check();
  await expectNoHorizontalPageOverflow(page);
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Scarica il QR' }).click(),
  ]);
  expect(decodePng(await readFile(await file.path()))).toBe(
    'WIFI:T:WPA;S:Ospiti;P:wifi-local-test;H:true;;',
  );
  await page.getByLabel('Sicurezza della rete').selectOption('nopass');
  await expect(password).toHaveCount(0);
  await page.getByLabel('Formato di download').selectOption('svg');
  const [open] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Scarica il QR' }).click(),
  ]);
  expect(decodePng(rasterizeSvg(await readFile(await open.path(), 'utf8'), 512))).toBe(
    'WIFI:T:nopass;S:Ospiti;P:;H:true;;',
  );
  expect(leaks).toEqual([]);
  for (const slug of ['whatsapp', 'biglietto-da-visita', 'dinamico-gratis']) {
    await page.goto('/qr-code-' + slug);
    await expectNoHorizontalPageOverflow(page);
  }
});

test('event preview and model work before registration', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Programma 14 giugno/ }).click();
  await expect(page.getByText('Concerto in cortile')).toBeVisible();
  await page
    .locator('#casi')
    .getByRole('link', { name: /Eventi/ })
    .click();
  await expect(page).toHaveURL(/modello=evento/);
  await page.getByRole('button', { name: /Materiali/ }).click();
  await expect(page.getByText('Concerto integrale')).toBeVisible();
  await expect(page.locator('footer')).toHaveCount(1);
  await page.locator('main').getByText('Accedi').click();
  await expect(page).toHaveURL(/login.*modello=evento/);
});
test('sample periods update the graph, totals and CSV', async ({ page }) => {
  await page.goto('/analytics');
  for (const n of [7, 30, 90]) {
    await page.getByRole('button', { name: n + ' giorni' }).click();
    const totals = await page.locator('main dd').allTextContents();
    const csv = decodeURIComponent(
      (await page.locator('a[download]').getAttribute('href'))!.split(',').slice(1).join(','),
    );
    const rows = csv.trim().split('\n').slice(1);
    expect(rows).toHaveLength(n);
    const sums = [3, 1, 2].map((col) =>
      rows.reduce((sum, row) => sum + Number(row.split(',')[col]), 0).toLocaleString('it-IT'),
    );
    expect(totals).toEqual(sums);
    expect(
      await page
        .locator('main [role=listitem] > div > span')
        .first()
        .evaluate((el) => getComputedStyle(el).position),
    ).toBe('static');
  }
});

test('short introductions use the width of their own section', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto('/links/new?modello=ristorante');
  await page.evaluate(() => document.fonts.ready);
  const intro = page.locator('.model-intro section > p').first();
  const lines = await intro.evaluate(
    (el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
  );
  expect(lines).toBeLessThan(1.1);

  await page.goto('/programmazione-oraria');
  const paragraphs = page.locator('.page-hero > .lead, section.band > .lead');
  await expect(paragraphs).toHaveCount(3);
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await paragraphs.evaluateAll((nodes) =>
        nodes.every((el) => Math.abs(el.clientWidth - el.parentElement!.clientWidth) <= 1),
      ),
    ).toBe(true);
    await expectNoHorizontalPageOverflow(page);
  }
});

test('the placeholder logo never covers QR warnings', async ({ page }) => {
  for (const path of ['/qr-code-dinamico-gratis', '/generatore-qr-code-gratis']) {
    await page.goto(path);
    await page.getByText('Altre opzioni', { exact: true }).click();
    const ticket = page.locator('#risultato [data-pending]');
    const overlay = () => ticket.evaluate((el) => getComputedStyle(el, '::after').content);
    const fg = page.getByLabel('Codice colore del QR');
    const bg = page.getByLabel('Codice colore dello sfondo');
    const alert = ticket.getByRole('alert');
    await expect(ticket).toHaveAttribute('data-pending', 'true');
    await bg.fill('#FF0000');
    await fg.fill('#FFFFFF');
    await expect(alert).toContainText('più scuro');
    expect(await overlay()).toBe('none');
    await page.getByLabel('URL di destinazione').fill('https://example.org/menu');
    if (path.includes('dinamico')) await page.getByLabel('URL breve').fill('esempio-menu');
    await bg.fill('#FFFFFF');
    await fg.fill('#DDDDDD');
    await expect(alert).toContainText('contrasto');
    expect(await overlay()).toBe('none');
    await fg.fill('#172045');
    await expect(alert).toHaveCount(0);
    await expect(ticket.getByRole('img')).toBeVisible();
    await expect(ticket).toHaveAttribute('data-pending', 'false');
  }
});

test('theme changes keep the login form intact and respect reduced motion', async ({ page }) => {
  await page.goto('/login');
  const email = page.getByLabel('Email', { exact: true });
  const password = page.getByLabel('Password', { exact: true });
  await email.fill('test@example.org');
  await password.fill('local-test');
  await page.getByRole('button', { name: 'Mostra password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Nascondi password' }).click();
  await page.getByRole('button', { name: 'Attiva tema scuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(email).toHaveValue('test@example.org');
  await expect(password).toHaveValue('local-test');
  await expect(password).toHaveAttribute('type', 'password');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Attiva tema chiaro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => document.getAnimations().map((a) => a.playState))).toEqual([]);
});

test('theme changes preserve the QR artwork and completed downloads give feedback', async ({
  page,
}) => {
  await page.goto('/generatore-qr-code-gratis');
  const url = 'https://example.org/menu';
  await page.getByLabel('URL di destinazione').fill(url);
  const ticket = page.locator('#risultato [data-pending]');
  await expect(ticket).toHaveAttribute('data-pending', 'false');
  const image = ticket.getByRole('img');
  const artwork = await image.getAttribute('src');
  expect(artwork).toBeTruthy();
  await page.getByRole('button', { name: 'Attiva tema scuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await image.getAttribute('src')).toBe(artwork);
  const [png] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Scarica il QR' }).click(),
  ]);
  const notification = page.getByRole('status').filter({ hasText: 'QR PNG pronto' });
  await expect(notification).toBeVisible();
  expect(decodePng(await readFile(await png.path()))).toBe(url);
  await expect(notification).toHaveCount(0);
});
