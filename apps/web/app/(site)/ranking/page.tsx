import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Pixel } from '@/components/pixel';
import type { RankedPlayer } from '@/lib/players';
import { loadRanking } from '@/lib/ranking';

export const metadata: Metadata = { title: 'Ranking', description: 'The best Boomyard players.' };
const PODIUM = ['finn-2', 'tank-1', 'duchess-1'];

const Row = ({ player: p, me }: { player: RankedPlayer; me: boolean }) => (
  <tr className={me ? 'me' : undefined}>
    <td>{p.place}</td>
    <th scope="row">
      {p.name}
      {me && ' (you)'}
    </th>
    <td>{p.title}</td>
    <td>{p.points}</td>
    <td>{p.wins}</td>
    <td>{p.matches}</td>
  </tr>
);

export default async function RankingPage() {
  await connection(); // always fresh, never saved at build time
  const ranking = await loadRanking();
  const { players, me } = ranking ?? { players: [], me: null };
  return (
    <div className="ranking">
      <h1>Top of the yard</h1>
      {!ranking && <p>The ranking is not here right now. Try again later. You can still play.</p>}
      {ranking && players.length === 0 && <p>Nobody is here yet. The first quick match decides who leads.</p>}
      {players.length > 0 && (
        <>
          <ol className="podium">
            {players.slice(0, 3).map((p, i) => (
              <li key={p.id}>
                <Pixel name={PODIUM[i]} />
                <strong>{p.name}</strong>
                <span>{p.points}</span>
              </li>
            ))}
          </ol>
          <table>
            <thead>
              <tr>
                <th scope="col">Place</th>
                <th scope="col">Player</th>
                <th scope="col">Title</th>
                <th scope="col">Points</th>
                <th scope="col">Wins</th>
                <th scope="col">Matches</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <Row key={p.id} player={p} me={p.id === me?.id} />
              ))}
              {me && me.place > players.length && <Row player={me} me />}
            </tbody>
          </table>
        </>
      )}
      <p>Log in and play quick matches to get points. Private rooms and training do not count.</p>
      <Link className="button" href="/play">
        Play
      </Link>
    </div>
  );
}
