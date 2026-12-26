import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/*.tsbuildinfo',
    ],
  },
  ...nextVitals,
  ...nextTypeScript,
  {
    settings: { react: { version: '19.2' } },
    rules: { '@next/next/no-html-link-for-pages': 'off' },
  },
];
