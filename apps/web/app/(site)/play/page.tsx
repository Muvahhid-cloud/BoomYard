import { cleanCode, safeChoice } from '@boomyard/core';
import type { Metadata } from 'next';
import { Lobby } from './lobby';

export const metadata: Metadata = { title: 'Play', description: 'Pick a fighter and a skin, then start a match.' };

export default async function PlayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { fighter, skin, room } = await searchParams;
  return (
    <Lobby
      asked={fighter === undefined ? null : safeChoice(fighter, skin)}
      invited={cleanCode(room)}
      server={process.env.GAME_SERVER ?? null}
    />
  );
}
