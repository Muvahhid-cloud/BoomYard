import type { Metadata } from 'next';
import Link from 'next/link';
import { Pixel } from '@/components/pixel';
import { getRanking } from '@/lib/ranking';

export const metadata: Metadata = { title: 'Ranking', description: 'The best Boomyard players.' };
const PODIUM = ['finn-2', 'tank-1', 'duchess-1'];

export default async function RankingPage() {
  const players = await getRanking();
  return (
    <div className="ranking">
      <h1>Top of the yard</h1>
      <p>These are sample players. Real ones appear here when online matches open.</p>
      <ol className="podium">
        {players.slice(0, 3).map((p, i) => (
          <li key={p.name}>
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
            <tr key={p.name}>
              <td>{p.place}</td>
              <th scope="row">{p.name}</th>
              <td>{p.title}</td>
              <td>{p.points}</td>
              <td>{p.wins}</td>
              <td>{p.matches}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Link className="button" href="/play">
        Start training
      </Link>
    </div>
  );
}
