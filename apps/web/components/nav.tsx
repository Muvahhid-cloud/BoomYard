'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { accountName } from '@/lib/account-name';

const PAGES = [
  ['/', 'Home'],
  ['/play', 'Play'],
  ['/ranking', 'Ranking'],
] as const;

export function Nav() {
  const here = usePathname();
  const [player, setPlayer] = useState('');
  useEffect(() => setPlayer(accountName()), [here]);
  const pages = [
    ...PAGES,
    player ? (['/account', player] as const) : (['/login', 'Log in'] as const),
    ['/private', 'Private match'] as const,
  ];
  return (
    <header className="nav">
      <Link href="/" className="logo">
        Boomyard
      </Link>
      <nav aria-label="Main">
        {pages.map(([href, name]) => (
          <Link key={href} href={href} aria-current={here === href ? 'page' : undefined}>
            {name}
          </Link>
        ))}
      </nav>
    </header>
  );
}
