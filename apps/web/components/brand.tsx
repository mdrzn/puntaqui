import type { CSSProperties } from 'react';

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      className="brand-mark"
      viewBox="0 0 40 40"
      width={size}
      height={size}
      fill="none"
    >
      <path
        d="M14 4H10a6 6 0 0 0-6 6v4M26 4h4a6 6 0 0 1 6 6v4M4 26v4a6 6 0 0 0 6 6h4M36 26v4a6 6 0 0 1-6 6h-3"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect x="15" y="15" width="10" height="10" rx="2.5" fill="currentColor" />
      <path d="M26.5 29.5 35 38" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={compact ? 'brand-logo-directional brand-logo-compact' : 'brand-logo-directional'}
      aria-label="PuntaQui"
    >
      <span>Punta</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 44 44"
        width={compact ? 30 : 38}
        height={compact ? 30 : 38}
        fill="none"
      >
        <circle cx="19" cy="19" r="12.5" stroke="currentColor" strokeWidth="6" />
        <path
          d="m27.5 27.5 10 10m0 0v-8m0 8h-8"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>ui</span>
    </span>
  );
}

export function BrandGlow({ style }: { style?: CSSProperties }) {
  return <span className="brand-glow" style={style} aria-hidden="true" />;
}

export function BrandLogoDirectional() {
  return <BrandLogo />;
}
