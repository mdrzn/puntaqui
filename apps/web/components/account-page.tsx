import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { BrandLogo } from './brand';
import { ThemeSwitch } from './theme-switch';
import { AccountFooter } from './site';

export function AccountPage({ children }: { children: ReactNode }) {
  return (
    <div className="account-page">
      <header className="account-nav">
        <Link href="/" className="wordmark">
          <BrandLogo />
        </Link>
        <ThemeSwitch />
      </header>
      <main className="account-panel">
        <div className="account-content">{children}</div>
        <div className="account-art" aria-hidden="true">
          <div className="liquid-orbit" />
          <div className="pixel-deck">
            <div className="sheet sheet-back" />
            <div className="sheet sheet-mid" />
            <div className="sheet sheet-front">
              <svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M3 3H44V44H3ZM17 17V30H30V17ZM54 3H95V44H54ZM68 17V30H81V17ZM3 54H44V95H3ZM17 68V81H30V68Z"
                />
                <path d="M54 54H95V68H81V81H68V95H54ZM81 81H95V95H81Z" />
              </svg>
            </div>
            <Image
              src="/brand/miele.webp"
              width={560}
              height={448}
              unoptimized
              loading="eager"
              alt=""
            />
          </div>
          <i className="art-spark" />
          <i className="art-spark small" />
          <div className="pixel-trail">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </main>
      <AccountFooter />
    </div>
  );
}
