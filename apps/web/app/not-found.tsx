import Link from 'next/link';
import { Nav } from '@/components/nav';
import { Pixel } from '@/components/pixel';

export default function NotFound() {
  return (
    <>
      <Nav />
      <main className="lost">
        <Pixel name="moss-2" />
        <h1>This page got blown up</h1>
        <p>Nothing is left at this address.</p>
        <Link className="button" href="/">
          Back home
        </Link>
      </main>
    </>
  );
}
