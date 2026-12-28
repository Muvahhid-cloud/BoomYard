// Sends match results to the website, which saves them. The game server itself never touches the database.
import { signNote, type PointsChange } from '@boomyard/core/signed';
import type { Report } from './room.ts';

const WAITS = [0, 1000, 3000, 5000]; // a new match starts after 12 seconds, so there is time for a few tries
const TIMEOUT = 8000;

export function sendResults(website: string, secret: string, waits = WAITS): Report {
  return async (result) => {
    for (const wait of waits) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        // the website counts every match id only once, so sending it again is safe
        const response = await fetch(new URL('/api/results', website), {
          method: 'POST',
          body: signNote('result', result, secret, 60),
          signal: AbortSignal.timeout(TIMEOUT),
        });
        if (response.ok) return (await response.json()) as Record<string, PointsChange>;
        console.error(`The website refused a result: ${response.status}`);
        // 401 can mean that the website still has an old key, and asks for the new one on the next try
        if (response.status < 500 && response.status !== 401) return null;
      } catch (error) {
        console.error('The website did not answer', (error as Error).message);
      }
    }
    return null;
  };
}
