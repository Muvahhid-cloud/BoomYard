import { titleFor } from '@boomyard/core';

export type RankedPlayer = {
  place: number;
  name: string;
  title: string;
  points: number;
  wins: number;
  matches: number;
};

// Sample players. In step 7 this list comes from the database, and nothing else on the page has to change.
const SAMPLE = [
  ['Player one', 1840, 42, 61],
  ['Player two', 1715, 38, 66],
  ['Player three', 1590, 31, 58],
  ['Player four', 1465, 24, 57],
  ['Player five', 1320, 15, 44],
  ['Player six', 1205, 6, 21],
  ['Player seven', 1130, 3, 19],
] as const;

export async function getRanking(): Promise<RankedPlayer[]> {
  return SAMPLE.map(([name, points, wins, matches], i) => ({
    place: i + 1,
    name,
    points,
    wins,
    matches,
    title: titleFor(points),
  }));
}
