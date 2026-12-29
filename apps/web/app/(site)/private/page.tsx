import { cleanCode, safeChoice } from '@boomyard/core';
import type { Metadata } from 'next';
import { Lobby } from '../play/lobby';

export const metadata: Metadata = {
  title: 'Private match',
  description: 'Make a room for you and your friends, with bots or without.',
};

export default async function PrivatePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { fighter, skin, room } = await searchParams;
  return (
    <Lobby
      friends
      asked={fighter === undefined ? null : safeChoice(fighter, skin)}
      invited={cleanCode(room)}
      server={process.env.GAME_SERVER ?? null}
    />
  );
}
