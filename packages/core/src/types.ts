import type { GunId } from './weapons.ts';

export type Vec3 = { x: number; y: number; z: number };

/** What a player is pressing. This is all a browser may ever send to the server. */
export type Input = {
  /** -1 to 1: back or forward */ forward: number;
  /** -1 to 1: left or right */ right: number;
  yaw: number;
  pitch: number;
  jump: boolean;
  dash: boolean;
  fire: boolean;
};

export type Fighter = {
  id: string;
  name: string;
  isBot: boolean;
  /** How good a bot is. People ignore it. */ skill: Skill;
  /** Middle of the feet */ pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  hp: number;
  score: number;
  falls: number;
  gun: GunId;
  ammo: number;
  /** Seconds until the next shot */ cool: number;
  dashTime: number;
  dashCool: number;
  /** Seconds of protection after coming back */ safe: number;
  /** Seconds until coming back. 0 means alive. */ respawn: number;
  grounded: boolean;
  /** A wall stopped the last move */ blocked: boolean;
  lastHitBy: string | null;
  lastHitAge: number;
};

export type Skill = 'easy' | 'normal' | 'hard';
/** Heals whoever touches it. respawn: seconds until it is back. */
export type Heart = { id: number; pos: Vec3; respawn: number };
export type Rocket = { id: number; gun: GunId; owner: string; pos: Vec3; vel: Vec3; age: number; bounces: number };
export type Drop = { id: number; gun: GunId; pos: Vec3; landed: boolean; life: number };
/** fuse: -1 is quiet, above 0 is about to blow up. respawn: seconds until it is back. */
export type Barrel = { id: number; pos: Vec3; fuse: number; respawn: number; litBy: string | null };

/** Things that happened in one tick. The game screen turns them into effects and sound. */
export type GameEvent =
  | { type: 'fired'; by: string; gun: GunId; pos: Vec3; dir: Vec3 }
  | { type: 'bounced'; pos: Vec3 }
  | { type: 'exploded'; pos: Vec3; radius: number; by: string | null; blocks: { index: number; kind: number }[]; fallen: { index: number; kind: number }[] }
  | { type: 'hit'; target: string; by: string | null; damage: number; from: Vec3 }
  | { type: 'knockout'; target: string; by: string | null; fell: boolean; pos: Vec3 }
  | { type: 'spawned'; id: string }
  | { type: 'jumped'; id: string }
  | { type: 'landed'; id: string; speed: number }
  | { type: 'dashed'; id: string }
  | { type: 'gunDropped'; gun: GunId; pos: Vec3 }
  | { type: 'gunTaken'; gun: GunId; by: string; pos: Vec3 }
  | { type: 'healed'; id: string; pos: Vec3 }
  /** Everything farther than radius from the middle is about to fall */
  | { type: 'edgeWarning'; radius: number }
  | { type: 'edgeFell'; radius: number; fallen: { index: number; kind: number }[] }
  | { type: 'over'; winner: string };
