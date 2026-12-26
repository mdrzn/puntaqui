import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const root = import.meta.dirname;
try {
  process.loadEnvFile(resolve(root, '.env'));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
const projectBrowserCache = resolve(root, 'playwright/.cache');
if (existsSync(projectBrowserCache)) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = projectBrowserCache;
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl === undefined || testDatabaseUrl === '') {
  throw new Error('TEST_DATABASE_URL is required for browser tests');
}

const parsedTestUrl = new URL(testDatabaseUrl);
const databaseName = decodeURIComponent(parsedTestUrl.pathname.replace(/^\//, ''));
if (
  !['127.0.0.1', 'localhost', '[::1]'].includes(parsedTestUrl.hostname) ||
  !/(?:^test(?:[_-]|$)|[_-]test$)/i.test(databaseName)
) {
  throw new Error('Browser tests require an explicitly named local test database');
}

if (process.env.DATABASE_URL !== undefined) {
  const productionUrl = new URL(process.env.DATABASE_URL);
  if (
    productionUrl.hostname === parsedTestUrl.hostname &&
    (productionUrl.port || '5432') === (parsedTestUrl.port || '5432') &&
    productionUrl.pathname === parsedTestUrl.pathname
  ) {
    throw new Error('Browser TEST_DATABASE_URL must not point to DATABASE_URL');
  }
}

export default defineConfig({
  testDir: './apps/web/e2e',
  outputDir: './test-results/playwright',
  globalSetup: './apps/web/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 90000,
  expect: { timeout: 10000 },
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4300',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'pnpm --filter @puntaqui/web exec next start -p 4300 -H 127.0.0.1',
    cwd: root,
    url: 'http://localhost:4300/login',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      APP_BASE_URL: 'http://localhost:4300',
      DATABASE_URL: testDatabaseUrl,
      UPLOAD_DIRECTORY: '/tmp/puntaqui-test-uploads',
      WEB_PORT: '4300',
    },
  },
});
