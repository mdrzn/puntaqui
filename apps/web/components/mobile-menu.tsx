'use client';
import Link from 'next/link';
import { useRef } from 'react';

export function MobileMenu({
  signedIn,
  loginUrl = '/login',
}: {
  signedIn: boolean;
  loginUrl?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  function close() {
    if (ref.current) ref.current.open = false;
  }
  return (
    <details
      ref={ref}
      className="mobile-menu"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          close();
          ref.current?.querySelector('summary')?.focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <summary aria-label="Menu di navigazione">
        <svg
          aria-hidden="true"
          width="23"
          height="23"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        >
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
      </summary>
      <div onClick={close}>
        <Link href="/generatore-qr-code-gratis">Generatore QR</Link>
        <Link href="/funzionalita">Funzioni</Link>
        <Link href="/soluzioni">Casi d’uso</Link>
        <Link href="/#come-funziona">Come funziona</Link>
        <Link href="/analytics">Statistiche</Link>
        <Link href="/gratuito">Servizio gratuito</Link>
        <Link href={signedIn ? '/dashboard' : loginUrl}>{signedIn ? 'I miei link' : 'Accedi'}</Link>
      </div>
    </details>
  );
}
