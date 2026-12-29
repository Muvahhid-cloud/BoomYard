import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { MenuSounds } from '@/components/menu-sounds';
import './globals.css';

const title = localFont({ src: '../fonts/PressStart2P.woff2', variable: '--font-title' });
const text = localFont({ src: '../fonts/Jersey10.woff2', variable: '--font-text' });
// Names can be written in Cyrillic. The browser only loads these when it sees such letters.
const titleRu = localFont({
  src: '../fonts/PressStart2P-cyrillic.woff2',
  variable: '--font-title-ru',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0400-045F' }],
});
const titleKz = localFont({
  src: '../fonts/PressStart2P-cyrillic-ext.woff2',
  variable: '--font-title-kz',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0460-052F' }],
});
const textRu = localFont({
  src: '../fonts/Handjet-cyrillic.woff2',
  variable: '--font-text-ru',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0400-045F' }],
});
const textKz = localFont({
  src: '../fonts/Handjet-cyrillic-ext.woff2',
  variable: '--font-text-kz',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0460-052F' }],
});
const fonts = [title, text, titleRu, titleKz, textRu, textKz].map((font) => font.variable).join(' ');

const { SITE_URL, VERCEL_PROJECT_PRODUCTION_URL: vercel } = process.env;
const site = SITE_URL ?? (vercel ? `https://${vercel}` : 'http://localhost:3100');

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: 'Boomyard: a rocket battle in your browser', template: '%s | Boomyard' },
  description: 'A third-person rocket battle where everything you hit falls apart. Play in your browser.',
  openGraph: {
    title: 'Boomyard',
    description: 'Rockets only. Everything you hit falls apart.',
    images: ['/media/share.jpg'],
  },
};
export const viewport: Viewport = { themeColor: '#16120f' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={fonts}>
      <body>
        <MenuSounds />
        {children}
      </body>
    </html>
  );
}
