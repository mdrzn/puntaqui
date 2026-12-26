import { ThemeSwitch } from '@/components/theme-switch';
import { SiteFooter } from '@/components/site';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DEFAULT_QR_DESIGN, renderQrSvg } from '@puntaqui/qr';
import { moments, demoUrl } from '@/lib/restaurant';
import { BrandLogo } from '@/components/brand';
import { Icon } from '@/components/icons';
import styles from './demo.module.css';
interface DemoItem {
  title: string;
  body: string;
}

interface RestaurantDemo {
  items: readonly DemoItem[];
}

const DEMOS: Record<string, RestaurantDemo> = {
  colazione: {
    items: [
      { title: 'Cappuccino e cornetto · €4', body: 'Caffè, latte e cornetto a scelta.' },
      { title: 'Pane, burro e marmellata · €5', body: 'Pane tostato e confettura di stagione.' },
      { title: 'Colazione salata · €8', body: 'Uova, pane tostato e verdure.' },
    ],
  },
  pranzo: {
    items: [
      {
        title: 'Pasta del giorno · €12',
        body: 'Preparazione espressa con ingredienti stagionali.',
      },
      { title: 'Insalata completa · €10', body: 'Verdure, cereali, formaggio e pane croccante.' },
      { title: 'Piatto della casa · €15', body: 'Secondo, contorno e acqua.' },
    ],
  },
  aperitivo: {
    items: [
      { title: 'Spritz della casa · €7', body: 'Servito con olive e focaccia.' },
      { title: 'Tagliere per due · €16', body: 'Formaggi, salumi e verdure marinate.' },
      { title: 'Analcolico agrumi · €6', body: 'Arancia, pompelmo, lime e soda.' },
    ],
  },
  cena: {
    items: [
      { title: 'Risotto di stagione · €15', body: 'Mantecato al momento con prodotti locali.' },
      { title: 'Pesce del giorno · €21', body: 'Cottura alla griglia e verdure.' },
      { title: 'Tiramisù · €7', body: 'Mascarpone, caffè e cacao.' },
    ],
  },
  prenota: {
    items: [
      { title: 'Pranzo', body: 'Dalle 12:00 alle 14:30' },
      { title: 'Aperitivo', body: 'Dalle 17:00 alle 18:00' },
      { title: 'Cena', body: 'Dalle 19:30 alle 22:30' },
    ],
  },
};

type Props = { params: Promise<{ momento: string[] }> };
async function selected({ params }: Props) {
  const key = (await params).momento.at(-1)?.toLowerCase();
  return moments.find((m) => m[1] === key) ?? notFound();
}
export function generateStaticParams() {
  return moments.map((m) => ({ momento: [m[1]] }));
}
export async function generateMetadata(props: Props) {
  const [time, key, title, , , target] = await selected(props);
  return {
    title: title + ' | Demo QR per ristoranti',
    description:
      'Alle ' +
      time +
      ' il QR del tavolo apre ' +
      target +
      '. Prova gli altri orari con lo stesso codice.',
    alternates: { canonical: '/esempio/ristorante/' + key },
  };
}
export default async function RestaurantExamplePage(props: Props) {
  const [time, key, title, start, end, target] = await selected(props);
  const booking = key === 'prenota';
  const svg = renderQrSvg(demoUrl, {
    ...DEFAULT_QR_DESIGN,
    foreground: '#172045',
    background: '#ffffff',
    moduleShape: 'rounded',
    finderShape: 'rounded',
  });
  return (
    <>
      <div className={styles.demo}>
        <header>
          <Link href="/" aria-label="PuntaQui">
            <BrandLogo />
          </Link>
          <ThemeSwitch />
          <Link href="/">Torna alla home</Link>
        </header>
        <main>
          <section>
            <h1>
              Alle <em>{time}</em> il QR apre {target}.
            </h1>
            <p>
              Questa è una demo. Cambia l’orario di scansione per vedere cosa aprirebbe un cliente
              con lo stesso QR sul tavolo.
            </p>
            <nav aria-label="Simula una scansione">
              {moments.map(([hour, slug, label]) => (
                <Link
                  key={slug}
                  href={'/esempio/ristorante/' + slug}
                  scroll={false}
                  aria-current={key === slug ? 'page' : undefined}
                  aria-label={hour + ' · ' + label}
                >
                  {hour}
                </Link>
              ))}
            </nav>
          </section>
          <article aria-labelledby="menu">
            <div className={styles.sign}>
              <Icon name={booking ? 'calendar' : 'restaurant'} size={26} />
            </div>
            <h2 id="menu">{title}</h2>
            <p>
              Ogni giorno dalle {start} alle {end}
              {booking ? ' del mattino' : ''}
            </p>
            <ul>
              {DEMOS[key]!.items.map((item) => {
                const [dish, price] = item.title.split(' · ');
                return (
                  <li key={dish}>
                    <strong>{dish}</strong>
                    <b>{price}</b>
                    <span>{item.body}</span>
                  </li>
                );
              })}
            </ul>
            <small>
              {booking
                ? 'Esempio di disponibilità. Le prenotazioni sono simulate.'
                : 'Menu e prezzi di esempio'}
            </small>
          </article>
          <div className={styles.next}>
            <div className={styles.scan}>
              <a
                href={demoUrl}
                aria-label="Apri la destinazione attuale"
                dangerouslySetInnerHTML={{ __html: svg }}
              />
              <div>
                <strong>Vuoi provarlo adesso?</strong>
                <p>
                  Inquadra il QR o <a href={demoUrl}>apri il link</a> per usare l’ora italiana
                  attuale.
                </p>
              </div>
            </div>
            <Link className="btn btn-accent" href="/links/new?modello=ristorante">
              Usa il modello Ristorante <Icon name="arrow" />
            </Link>
          </div>
        </main>
      </div>
      <SiteFooter />
    </>
  );
}
