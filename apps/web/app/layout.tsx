import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import './interaction.css';

const baloo = localFont({
  src: './fonts/baloo-2-latin-wght-normal.woff2',
  weight: '400 800',
  variable: '--font-baloo',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://puntaqui.it'),
  title: { default: 'PuntaQui | QR dinamici che restano utili', template: '%s | PuntaQui' },
  description:
    'Stampa una volta, cambia quando vuoi. Crea QR dinamici, aggiorna la destinazione, programma contenuti e misura le scansioni senza ristampare nulla.',
  openGraph: {
    type: 'website',
    siteName: 'PuntaQui',
    locale: 'it_IT',
    title: 'PuntaQui | Dai valore a ogni scansione',
    description: 'QR dinamici che puoi aggiornare, programmare e misurare senza ristampare nulla.',
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
  colorScheme: 'light dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      suppressHydrationWarning
      lang="it"
      data-scroll-behavior="smooth"
      className={baloo.variable}
    >
      <head>
        {/* Apply the saved palette before the first paint, including full page auth transitions. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('puntaqui.tema')==='dark'){document.documentElement.dataset.theme='dark'}}catch{}",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
