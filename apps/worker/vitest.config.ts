import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@puntaqui/contracts': src('../../packages/contracts/src/index.ts'),
      '@puntaqui/config': src('../../packages/config/src/index.ts'),
      '@puntaqui/rules': src('../../packages/rules/src/index.ts'),
      '@puntaqui/security': src('../../packages/security/src/index.ts'),
      '@puntaqui/qr': src('../../packages/qr/src/index.ts'),
      '@puntaqui/analytics': src('../../packages/analytics/src/index.ts'),
      '@puntaqui/db': src('../../packages/db/src/index.ts'),
      '@puntaqui/testing': src('../../packages/testing/src/index.ts'),
    },
  },
  test: {
    fileParallelism: false,
  },
});
