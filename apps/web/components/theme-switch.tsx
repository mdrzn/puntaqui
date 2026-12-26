'use client';

import { useEffect } from 'react';

const key = 'puntaqui.tema';

function apply(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#10162c' : '#ffffff');
}

export function ThemeSwitch() {
  useEffect(() => {
    // Next can remount the document on a 404, without running the head script again.
    try {
      apply(localStorage.getItem(key) === 'dark');
    } catch {
      // Keep the in-memory choice when storage is disabled.
    }
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) apply(event.newValue === 'dark');
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function toggle() {
    const root = document.documentElement;
    const dark = root.dataset.theme !== 'dark';
    function change() {
      apply(dark);
      try {
        localStorage.setItem(key, dark ? 'dark' : 'light');
      } catch {
        // The switch still works in a tab with storage disabled.
      }
    }
    if (
      !document.startViewTransition ||
      !('registerProperty' in CSS) ||
      !CSS.supports('mask-image', 'radial-gradient(circle, black, transparent)') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      change();
      return;
    }
    if (root.hasAttribute('data-switching')) return;
    root.setAttribute('data-switching', '');
    const transition = document.startViewTransition(change);
    // A backgrounded tab may skip the animation. The preference still applies.
    void transition.ready.catch(() => {});
    void transition.finished.finally(() => root.removeAttribute('data-switching'));
  }

  return (
    <button className="theme-switch" type="button" onClick={toggle}>
      <span className="theme-night">
        <span className="visually-hidden">Attiva tema scuro</span>
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20.7 14.2A9.1 9.1 0 0 1 9.8 3.3a9 9 0 1 0 10.9 10.9Z" />
          <path d="M17 3v5m-2.5-2.5h5" strokeLinecap="round" />
        </svg>
      </span>
      <span className="theme-day">
        <span className="visually-hidden">Attiva tema chiaro</span>
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4.25" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </svg>
      </span>
    </button>
  );
}
