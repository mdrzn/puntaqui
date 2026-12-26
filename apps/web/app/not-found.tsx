import Link from 'next/link';
import { SiteHeader, SiteFooter } from '@/components/site';

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="shell model-intro">
        <section>
          <h1>404</h1>
          <p>La pagina non è disponibile. Controlla l’indirizzo o torna alla pagina iniziale.</p>
          <div className="actions-row">
            <Link className="btn btn-accent" href="/">
              Torna alla home
            </Link>
            <Link href="/generatore-qr-code-gratis">Crea un QR</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
