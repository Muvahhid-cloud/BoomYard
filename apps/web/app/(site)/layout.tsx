import type { ReactNode } from 'react';
import { Nav } from '@/components/nav';

/** Every page with the menu on top. A match uses the whole screen, so it is outside this folder. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip" href="#main">
        Skip to the page
      </a>
      <Nav />
      <main id="main">{children}</main>
    </>
  );
}
