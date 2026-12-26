import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';

const nextConfig: NextConfig = {
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  poweredByHeader: false,
  async redirects() {
    return [
      {
        source: '/esempio/ristorante/promo',
        destination: '/esempio/ristorante/aperitivo',
        permanent: false,
      },
    ];
  },
  // Node 24.19 can close the spawned TypeScript CLI pipe before Next receives
  // its --showConfig output. The compiler API performs the same checks without
  // that child-process boundary and keeps native production builds reliable.
  experimental: { useTypeScriptCli: false },
  // Pure workspace packages get bundled; db/auth stay external because the
  // migration runner resolves the migrations folder relative to its file.
  transpilePackages: ['@puntaqui/config', '@puntaqui/contracts', '@puntaqui/rules'],
  serverExternalPackages: ['pg', '@puntaqui/db', '@puntaqui/auth', '@resvg/resvg-js'],
  // serverExternalPackages does not catch imports reached through bundled
  // workspace symlinks, so the native resvg binding is externalized directly.
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals.push({ '@resvg/resvg-js': 'commonjs @resvg/resvg-js' });
    }
    return config;
  },
};

export default nextConfig;
