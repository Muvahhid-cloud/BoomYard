import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { Nav } from '@/components/nav';
import './globals.css';

const title = localFont({ src: '../fonts/PressStart2P.woff2', variable: '--font-title' });
const text = localFont({ src: '../fonts/Jersey10.woff2', variable: '--font-text' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? 'http://localhost:3100'),
  title: { default: 'Boomyard: a rocket battle in your browser', template: '%s | Boomyard' },
  description: 'A third-person rocket battle where everything you hit falls apart. Play in your browser.',
  openGraph: { title: 'Boomyard', description: 'Rockets only. Everything you hit falls apart.', images: ['/media/share.jpg'] },
};
export const viewport: Viewport = { themeColor: '#16120f' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${title.variable} ${text.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to the page</a>
        <Nav />
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
