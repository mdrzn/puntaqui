import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@puntaqui/contracts': src('../contracts/src/index.ts'),
      '@puntaqui/config': src('../config/src/index.ts'),
      '@puntaqui/db': src('../db/src/index.ts'),
      '@puntaqui/testing': src('../testing/src/index.ts'),
    },
  },
  test: {
    fileParallelism: false,
  },
});
