export type Gun = {
  name: string;
  text: string;
  color: string;
  ammo: number;
  /** Seconds between shots */ rate: number;
  /** Blocks per second */ speed: number;
  /** Blocks destroyed around the hit */ radius: number;
  /** Damage in the middle of the explosion */ damage: number;
  /** How big the rocket looks */ size: number;
  /** Rockets per shot */ count?: number;
  spread?: number;
  /** How hard it turns towards a target */ homing?: number;
  gravity?: number;
  bounces?: number;
};

export const GUNS = {
  boomer: { name: 'BOOMER', text: 'Your own launcher. It never runs dry.', color: '#ff8a1f', ammo: Infinity, rate: 0.72, speed: 32, radius: 2.3, damage: 46, size: 1 },
  trident: { name: 'TRIDENT', text: 'Three rockets, one pull.', color: '#ffe600', ammo: 6, rate: 0.85, speed: 30, radius: 2.1, damage: 38, size: 0.9, count: 3, spread: 0.11 },
  hound: { name: 'HOUND', text: 'It turns corners to find them.', color: '#ff3d7f', ammo: 5, rate: 0.95, speed: 20, radius: 2.5, damage: 52, size: 1.05, homing: 5.5 },
  pinball: { name: 'PINBALL', text: 'Bounces four times, then goes off.', color: '#7ad13c', ammo: 8, rate: 0.6, speed: 24, radius: 2.6, damage: 50, size: 1.1, gravity: 17, bounces: 4 },
  hornet: { name: 'HORNET', text: 'A swarm of tiny, angry rockets.', color: '#2fd4d0', ammo: 45, rate: 0.1, speed: 36, radius: 1.25, damage: 13, size: 0.55, spread: 0.05 },
  sunburn: { name: 'SUNBURN', text: 'One shot. Stand far away.', color: '#ff4713', ammo: 1, rate: 1.2, speed: 17, radius: 7, damage: 150, size: 2.3 },
} satisfies Record<string, Gun>;

export type GunId = keyof typeof GUNS;
export const gunOf = (id: GunId): Gun => GUNS[id];
/** Guns that fall from the sky. The Boomer never does: everyone starts with it. */
export const DROP_GUNS: readonly GunId[] = ['trident', 'hound', 'pinball', 'hornet', 'sunburn'];
