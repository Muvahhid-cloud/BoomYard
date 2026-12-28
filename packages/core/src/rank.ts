export const START_POINTS = 1200;

/** The title next to a player's name in the ranking */
export function titleFor(points: number): string {
  if (points >= 1700) return 'Legend';
  if (points >= 1450) return 'Wrecker';
  if (points >= START_POINTS) return 'Bomber';
  return 'Rookie';
}

const BY_PLACE = [16, 8, 2, -6, -12];
const FOR_EACH_BEATEN = 4;

/** Points after a quick match. Beating other signed-in players brings more than beating bots and guests. */
export function pointsFor(place: number, beatenPlayers: number): number {
  return (BY_PLACE[place - 1] ?? 0) + FOR_EACH_BEATEN * beatenPlayers;
}
