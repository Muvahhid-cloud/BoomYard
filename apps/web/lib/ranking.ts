import { database, hasDatabase } from './db';
import { getRanking, placeOf, type RankedPlayer } from './players';
import { currentPlayer } from './session';

export type RankingPage = { players: RankedPlayer[]; me: RankedPlayer | null };

/** Null when the database is away. The rest of the website works without it. */
export async function loadRanking(): Promise<RankingPage | null> {
  if (!hasDatabase()) return null;
  try {
    const db = await database();
    const [players, player] = await Promise.all([getRanking(db), currentPlayer()]);
    return { players, me: player && (await placeOf(db, player.id)) };
  } catch (error) {
    console.error('The ranking did not load', error);
    return null;
  }
}
