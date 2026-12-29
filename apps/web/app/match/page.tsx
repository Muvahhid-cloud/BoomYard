import { cleanArena, cleanBots, cleanCode, safeChoice, SKILLS, type Skill } from '@boomyard/core';
import type { Metadata, Viewport } from 'next';
import { MatchLoader } from './match-loader';

export const metadata: Metadata = { title: 'Match', robots: { index: false } };

/** Uses the whole screen, also next to the camera hole. match.css keeps the buttons away from it. */
export const viewport: Viewport = { viewportFit: 'cover', themeColor: '#16120f' };

export default async function MatchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { fighter, skin, bots, arena, online, room } = await searchParams;
  const skill = typeof bots === 'string' && Object.hasOwn(SKILLS, bots) ? (bots as Skill) : 'normal';
  const mode = room !== undefined ? 'join' : online === 'create' ? 'create' : online === 'quick' ? 'quick' : null;
  return (
    <MatchLoader
      {...safeChoice(fighter, skin)}
      bots={skill}
      roomBots={cleanBots(bots)}
      arena={cleanArena(arena)}
      mode={mode}
      code={cleanCode(room)}
      server={process.env.GAME_SERVER ?? null}
    />
  );
}
