import { FIGHTERS, titleFor } from '@boomyard/core';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DeleteForm, PasswordForm } from '@/components/account-form';
import { Pixel } from '@/components/pixel';
import { database } from '@/lib/db';
import { lastMatches, placeOf } from '@/lib/players';
import { currentPlayer } from '@/lib/session';
import { logOut } from '../login/actions';

export const metadata: Metadata = { title: 'Your account', robots: { index: false } };
const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' });

export default async function AccountPage() {
  const player = await currentPlayer();
  if (!player) redirect('/login');
  const db = await database();
  const [ranked, matches] = await Promise.all([placeOf(db, player.id), lastMatches(db, player.id)]);
  const favourite = matches[0]?.fighter ?? 'finn';
  const numbers = [
    ['Points', player.points],
    ['Place', ranked?.place ?? 'None yet'],
    ['Wins', player.wins],
    ['Matches', player.matches],
  ];
  return (
    <div className="account">
      <header>
        <Pixel name={`${favourite}-0`} />
        <div>
          <h1>{player.name}</h1>
          <p>{titleFor(player.points)}</p>
        </div>
        <form action={logOut}>
          <button className="button light">Log out</button>
        </form>
      </header>
      <dl className="numbers">
        {numbers.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h2>Last matches</h2>
      {matches.length === 0 ? (
        <p>None yet. Play a quick match to get your first points.</p>
      ) : (
        <table className="history">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Fighter</th>
              <th scope="col">Place</th>
              <th scope="col">Knockouts</th>
              <th scope="col">Falls</th>
              <th scope="col">Points</th>
            </tr>
          </thead>
          <tbody>
            {matches.map((m) => (
              <tr key={m.id}>
                <td>{day.format(m.ended_at)}</td>
                <th scope="row">{FIGHTERS.find((f) => f.id === m.fighter)?.name}</th>
                <td>{m.place}</td>
                <td>{m.knockouts}</td>
                <td>{m.falls}</td>
                <td>{m.change > 0 ? `+${m.change}` : m.change}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Link className="button" href="/play">
        Play
      </Link>
      <details>
        <summary>Change password</summary>
        <PasswordForm />
      </details>
      <details>
        <summary>Delete account</summary>
        <p>This deletes your name, your points and your matches. Nobody can bring them back.</p>
        <DeleteForm />
      </details>
    </div>
  );
}
