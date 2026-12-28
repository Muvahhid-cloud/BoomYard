/** Everyone you can play as. Skins only change the look. How they look is drawn by the game screen. */
export const FIGHTERS = [
  { id: 'finn', name: 'FINN', color: '#ff5a2b', skins: ['Classic', 'Shark', 'Ronin', 'Astronaut'] },
  { id: 'tank', name: 'TANK', color: '#25c9c6', skins: ['Classic', 'Knight', 'Digger', 'Phantom'] },
  { id: 'moss', name: 'MOSS', color: '#86dd3f', skins: ['Classic', 'Cactus', 'Mushroom', 'Dragon'] },
  { id: 'duchess', name: 'DUCHESS', color: '#ff5fa2', skins: ['Classic', 'Ice Queen', 'Vampire', 'Popstar'] },
  { id: 'beans', name: 'BEANS', color: '#ffcf1a', skins: ['Classic', 'Bee', 'Chef', 'Golden'] },
] as const;
export type FighterId = (typeof FIGHTERS)[number]['id'];

/** Turns anything a browser sends into a choice that exists. */
export function safeChoice(fighter: unknown, skin: unknown): { fighter: FighterId; skin: number } {
  const found = FIGHTERS.find((f) => f.id === fighter) ?? FIGHTERS[0], n = Number(skin);
  return { fighter: found.id, skin: Number.isInteger(n) && n >= 0 && n < found.skins.length ? n : 0 };
}
