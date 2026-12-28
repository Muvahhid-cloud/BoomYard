import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EnterForm } from '@/components/account-form';
import { Pixel } from '@/components/pixel';
import { currentPlayer } from '@/lib/session';

export const metadata: Metadata = { title: 'Log in', description: 'Collect points and climb the ranking.' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  if (await currentPlayer().catch(() => null)) redirect('/account');
  const isNew = (await searchParams).new !== undefined;
  return (
    <div className="login">
      <div className="login-box">
        <h1>{isNew ? 'New player' : 'Welcome back'}</h1>
        <EnterForm key={String(isNew)} isNew={isNew} />
        {isNew && (
          <p>
            We only save your name, your password in a form nobody can read, and your matches. There is no email, so
            nobody can reset a lost password. Keep it safe.
          </p>
        )}
        <p>
          {isNew ? 'Already have an account? ' : 'New here? '}
          <Link href={isNew ? '/login' : '/login?new'}>{isNew ? 'Log in' : 'Create an account'}</Link>
        </p>
      </div>
      <Pixel name="duchess-1" />
    </div>
  );
}
