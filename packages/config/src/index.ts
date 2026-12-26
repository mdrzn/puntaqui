import { z } from 'zod';

const portSchema = z.coerce.number().int().min(1).max(65535);

// Empty strings in .env files mean "unset".
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value);

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(['development', 'test', 'production']).default('development'),
  ),
  APP_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  WEB_PORT: z.preprocess(emptyToUndefined, portSchema.default(4100)),
  REDIRECT_PORT: z.preprocess(emptyToUndefined, portSchema.default(4200)),
  FREE_REDIRECT_HOST: z.preprocess(emptyToUndefined, z.string().default('puntaqui.com')),
  PREMIUM_REDIRECT_HOST: z.preprocess(emptyToUndefined, z.string().default('pqui.it')),
  DATABASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  IP_HASH_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
  GOOGLE_WEB_RISK_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  EMAIL_PROVIDER_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  EMAIL_FROM: z.preprocess(emptyToUndefined, z.string().min(3).optional()),
  TEST_DATABASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  UPLOAD_DIRECTORY: z.preprocess(emptyToUndefined, z.string().default('./data/uploads')),
});

export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  appBaseUrl: string | undefined;
  webPort: number;
  redirectPort: number;
  freeRedirectHost: string;
  premiumRedirectHost: string;
  databaseUrl: string | undefined;
  ipHashSecret: string | undefined;
  googleWebRiskApiKey: string | undefined;
  emailProviderApiKey: string | undefined;
  emailFrom: string | undefined;
  testDatabaseUrl: string | undefined;
  uploadDirectory: string;
}

export interface LoadEnvOptions {
  /** Variable source; defaults to process.env. Injectable for tests. */
  source?: Record<string, string | undefined>;
  /** Throw unless DATABASE_URL is present and valid. */
  requireDatabase?: boolean;
}

export function loadEnv(options: LoadEnvOptions = {}): AppEnv {
  const source = options.source ?? process.env;
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration — ${details}`);
  }
  const env = parsed.data;
  if (options.requireDatabase && !env.DATABASE_URL) {
    throw new Error('Invalid environment configuration — DATABASE_URL is required');
  }
  return {
    nodeEnv: env.NODE_ENV,
    appBaseUrl: env.APP_BASE_URL,
    webPort: env.WEB_PORT,
    redirectPort: env.REDIRECT_PORT,
    freeRedirectHost: env.FREE_REDIRECT_HOST,
    premiumRedirectHost: env.PREMIUM_REDIRECT_HOST,
    databaseUrl: env.DATABASE_URL,
    ipHashSecret: env.IP_HASH_SECRET,
    googleWebRiskApiKey: env.GOOGLE_WEB_RISK_API_KEY,
    emailProviderApiKey: env.EMAIL_PROVIDER_API_KEY,
    emailFrom: env.EMAIL_FROM,
    testDatabaseUrl: env.TEST_DATABASE_URL,
    uploadDirectory: env.UPLOAD_DIRECTORY,
  };
}

/**
 * Load a dotenv-style file into process.env without failing when the file
 * does not exist. Values already present in process.env win.
 */
export function loadDotEnvFile(path?: string): void {
  try {
    process.loadEnvFile(path);
  } catch {
    // Missing .env file is fine: systemd provides the environment in production.
  }
}
