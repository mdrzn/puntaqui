import { ThemeSwitch } from '@/components/theme-switch';
import { MobileMenu } from './mobile-menu';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { getSession } from '@/lib/auth';
import { BrandLogo } from '@/components/brand';
import { Icon } from '@/components/icons';
import layout from './marketing-layout.module.css';

export async function SiteHeader({
  active,
  creator = false,
  loginUrl = '/login',
}: {
  active?: string;
  creator?: boolean;
  loginUrl?: string;
}) {
  const session = await getSession();
  const items = [
    ['/generatore-qr-code-gratis', 'Generatore QR'],
    ['/funzionalita', 'Funzioni'],
    ['/soluzioni', 'Casi d’uso'],
    ['/#come-funziona', 'Come funziona'],
    ['/gratuito', 'Servizio gratuito'],
  ] as const;
  return (
    <header className="site-header">
      <div className="shell topbar">
        <Link href="/" className="wordmark">
          <BrandLogo />
        </Link>
        <nav className="primary-nav" aria-label="Navigazione principale">
          {items.map(([href, label]) => (
            <Link key={href} href={href} aria-current={active === href ? 'page' : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <nav className="nav-actions" aria-label="Account">
          <ThemeSwitch />
          {session !== null ? (
            <Link href="/dashboard" className="btn btn-accent btn-small">
              I miei link <Icon name="arrow" size={16} />
            </Link>
          ) : creator ? (
            <Link href={loginUrl} className="btn btn-accent btn-small">
              Accedi
            </Link>
          ) : (
            <>
              <Link href={loginUrl} className="nav-login">
                Accedi
              </Link>
              <Link href="/generatore-qr-code-gratis" className="btn btn-accent btn-small">
                Crea un QR <Icon name="arrow" size={16} />
              </Link>
            </>
          )}
          <MobileMenu signedIn={session !== null} loginUrl={loginUrl} />
        </nav>
      </div>
    </header>
  );
}

export function AppHeader() {
  return (
    <header className="site-header app-header">
      <div className="shell topbar">
        <Link href="/dashboard" className="wordmark">
          <BrandLogo compact />
        </Link>
        <nav className="primary-nav" aria-label="Area riservata">
          <Link href="/">Sito pubblico</Link>
        </nav>
        <nav className="nav-actions">
          <ThemeSwitch />
          <Link href="/dashboard">I miei link</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-grid">
        <div>
          <span className="wordmark">
            <BrandLogo compact />
          </span>
          <p className="hint" style={{ marginTop: '0.5rem' }}>
            Link brevi e QR dinamici per attività italiane. Lo stesso codice stampato, la
            destinazione che decidi tu.
          </p>
        </div>
        <nav aria-label="Prodotto">
          <strong>Prodotto</strong>
          <Link href="/generatore-qr-code-gratis">QR statici</Link>
          <Link href="/qr-dinamici">QR dinamici</Link>
          <Link href="/link-brevi">Link brevi</Link>
          <Link href="/programmazione-oraria">Programmazione oraria</Link>
          <Link href="/analytics">Statistiche</Link>
          <Link href="/sicurezza">Sicurezza</Link>
        </nav>
        <nav aria-label="Azienda">
          <strong>PuntaQui</strong>
          <Link href="/soluzioni">Soluzioni</Link>
          <Link href="/gratuito">Servizio gratuito</Link>
          <Link href="/progetto">Il progetto</Link>
          <Link href="/registrazione">Crea account</Link>
        </nav>
        <nav aria-label="Note legali">
          <strong>Legale</strong>
          <Link href="/termini">Termini di servizio</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/cookie">Cookie</Link>
          <Link href="/uso-consentito">Uso consentito</Link>
        </nav>
      </div>
      <div className="shell footer-legal">
        <span>© {new Date().getFullYear()} PuntaQui</span>
        <span>PuntaQui · AGPL-3.0</span>
        <span>QR statici e dinamici gratuiti.</span>
        <Link href="/segnala-abuso">Segnala un abuso</Link>
      </div>
    </footer>
  );
}

/** Marketing page scaffold: header, content, footer. */
export async function MarketingPage({
  active,
  children,
}: {
  active?: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader {...(active !== undefined ? { active } : {})} />
      <main className={`shell ${layout.page}`}>{children}</main>
      <SiteFooter />
    </>
  );
}

/** Feature-page hero: eyebrow, display headline, lead paragraph. */
export function PageHero({
  title,
  action,
  lead,
}: {
  eyebrow?: string;
  action?: [string, string];
  title: ReactNode;
  lead: string;
}) {
  return (
    <div className="page-hero">
      <h1>{title}</h1>
      <p className="lead">{lead}</p>
      {action && (
        <div className="actions-row">
          <Link className="btn btn-accent" href={action[0]}>
            {action[1]} <Icon name="arrow" size={17} />
          </Link>
        </div>
      )}
    </div>
  );
}

export function CtaBand({
  title,
  note,
  action = ['/qr-code-dinamico-gratis', 'Crea un QR dinamico'],
}: {
  title: string;
  note?: string;
  action?: [string, string];
}) {
  return (
    <section className="cta-band">
      <h2>{title}</h2>
      {note !== undefined && <p className="hint">{note}</p>}
      <div className="actions-row">
        <Link href={action[0]} className="btn btn-accent">
          {action[1]}
        </Link>
        <Link href="/gratuito" className="btn btn-ghost">
          Funzioni e limiti
        </Link>
      </div>
    </section>
  );
}

export function AccountFooter() {
  return (
    <footer className="shell account-footer">
      <Link href="/">PuntaQui</Link>
      <Link href="/gratuito">Limiti</Link>
      <Link href="/privacy">Privacy</Link>
      <Link href="/cookie">Cookie</Link>
      <Link href="/termini">Termini</Link>
    </footer>
  );
}
