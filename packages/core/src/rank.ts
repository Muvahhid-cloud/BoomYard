export const START_POINTS = 1200;

/** The title next to a player's name in the ranking */
export function titleFor(points: number): string {
  if (points >= 1700) return 'Legend';
  if (points >= 1450) return 'Wrecker';
  if (points >= START_POINTS) return 'Bomber';
  return 'Rookie';
}
