import { GUNS, type GunId } from './weapons.ts';

export type Power = {
  name: string;
  text: string;
  color: string;
  /** How much you get: damage for the shield, seconds for the others */ full: number;
};

/** Power-ups fall from the sky like guns. You can have several at once, and lose them when you are knocked out. */
export const POWERS = {
  shield: { name: 'SHIELD', text: 'Takes the next 60 damage.', color: '#5aa9ff', full: 60 },
  jetpack: { name: 'JETPACK', text: 'Hold jump to fly.', color: '#e9f0ff', full: 3 },
  double: { name: 'DOUBLE', text: 'Your rockets hurt twice as much.', color: '#b678ff', full: 8 },
  magnet: { name: 'MAGNET', text: 'Pulls guns and power-ups to you.', color: '#ff5468', full: 12 },
} satisfies Record<string, Power>;

export type PowerId = keyof typeof POWERS;
/** Anything that can fall from the sky */
export type ItemId = GunId | PowerId;
export const POWER_IDS = Object.keys(POWERS) as PowerId[];
export const isPower = (id: ItemId): id is PowerId => id in POWERS;
export const itemOf = (id: ItemId): { name: string; text: string; color: string } =>
  isPower(id) ? POWERS[id] : GUNS[id];
export const noPowers = (): Record<PowerId, number> => ({ shield: 0, jetpack: 0, double: 0, magnet: 0 });
