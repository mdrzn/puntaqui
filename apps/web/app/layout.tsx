import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const inter = localFont({
  src: './fonts/inter-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
});

const manrope = localFont({
  src: './fonts/manrope-latin-wght-normal.woff2',
  weight: '200 800',
  variable: '--font-manrope',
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
  themeColor: '#fbf8f1',
  colorScheme: 'light',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className={`${inter.variable} ${manrope.variable}`}>
      <body>{children}</body>
    </html>
  );
}
