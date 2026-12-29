// The messages between a browser and the game server. The server checks everything that comes in.
import { cleanArena, type ArenaChoice, type ArenaId } from './arenas.ts';
import { SKILLS } from './bots.ts';
import { safeChoice, type FighterId } from './fighters.ts';
import { POWER_IDS, type ItemId } from './powers.ts';
import type { Drop, Fighter, GameEvent, Input, Rocket, Skill } from './types.ts';
import { GUNS, type GunId } from './weapons.ts';

/** Goes up when old browsers and new servers no longer understand each other */
export const PROTOCOL = 2;
/** The server sends an update after this many ticks */
export const SNAPSHOT_EVERY = 3;
export const NAME_LENGTH = 12;
/** Room codes have no vowels, so they never spell a word */
export const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
const MOST_INPUTS = 20; // in one message

/** Who fights in the empty places of a room */
export type RoomBots = Skill | 'none';
export const cleanBots = (bots: unknown): RoomBots =>
  bots === 'none' || (typeof bots === 'string' && Object.hasOwn(SKILLS, bots)) ? (bots as RoomBots) : 'normal';

export type Join = {
  t: 'join';
  v: number;
  name: string;
  fighter: FighterId;
  skin: number;
  /** quick: any open match. create: a new private room. join: the room with this code. */ mode:
    'quick' | 'create' | 'join';
  code: string;
  /** For a new private room */ bots: RoomBots;
  arena: ArenaChoice;
  /** Gives you your old place back after a lost connection */ token: string;
  /** Proves who you are, signed by the website. Empty for guests. */ ticket: string;
};
/** `first` is the number of the first controls in the list. The others count up from there. */
export type Controls = { t: 'input'; first: number; list: Input[] };
export type ClientMessage = Join | Controls;

export type Problem = 'no-room' | 'full' | 'busy' | 'old-version' | 'bad-message' | 'elsewhere';
export type Seat = { id: string; name: string; skin: number; bot: boolean; /** Nobody is here */ away: boolean };
/** Everything about your own fighter, exact enough to predict its next moves */
export type OwnState = Omit<
  Fighter,
  'id' | 'name' | 'isBot' | 'away' | 'skill' | 'lastHitBy' | 'lastHitAge' | 'blocked'
>;
/** Explosions name only the numbers of the blocks. The browser knows what kind they are. */
export type WireEvent =
  | Exclude<GameEvent, { type: 'exploded' | 'edgeFell' }>
  | (Omit<Extract<GameEvent, { type: 'exploded' }>, 'blocks' | 'fallen'> & { blocks: number[]; fallen: number[] })
  | { type: 'edgeFell'; radius: number };

/** The world at one tick, as short lists of numbers */
export type World = {
  tick: number;
  time: number;
  radius: number;
  fighters: number[][];
  rockets: number[][];
  drops: number[][];
  /** For each one: is it gone, and how high is it */ hearts: number[][];
  /** The same, and whether the fuse burns */ barrels: number[][];
};
export type Snapshot = World & {
  t: 'snap';
  /** The last of your controls that is included */ ack: number;
  me: OwnState;
  events: [tick: number, event: WireEvent][];
};
export type Welcome = {
  t: 'welcome';
  you: string;
  token: string;
  code: string;
  open: boolean;
  arena: ArenaId;
  /** False in a private room where only people fight */ bots: boolean;
  /** Seconds until the match starts. 0 when it is already running. */ wait: number;
  over: boolean;
  /** One bit for every block that is still there, as base64 */ blocks: string;
  roster: Seat[];
  world: World;
  me: OwnState;
};
/** After a quick match, for signed-in players. No change: played too little, or the website did not answer. */
export type PointsNews = { t: 'points'; change: number; points: number } | { t: 'points'; missing: 'short' | 'lost' };
export type ServerMessage =
  Welcome | Snapshot | PointsNews | { t: 'roster'; roster: Seat[] } | { t: 'problem'; problem: Problem };

export const ITEMS: readonly ItemId[] = [...(Object.keys(GUNS) as GunId[]), ...POWER_IDS];
const round = (n: number, steps: number) => Math.round(n * steps) / steps;
const flag = (value: boolean, bit: number) => (value ? bit : 0);

export function packFighter(f: Fighter): number[] {
  const { pos, vel, powers } = f;
  return [
    ...[pos.x, pos.y, pos.z].map((n) => round(n, 1000)),
    ...[vel.x, vel.y, vel.z].map((n) => round(n, 20)),
    round(f.yaw, 1000),
    round(f.pitch, 1000),
    Math.ceil(f.hp),
    ITEMS.indexOf(f.gun),
    round(f.respawn, 100),
    f.score,
    f.falls,
    flag(f.grounded, 1) + flag(f.flying, 2) + flag(f.dashTime > 0, 4) + flag(f.away, 8),
    ...POWER_IDS.map((id) => round(powers[id], 10)),
  ];
}
export function unpackFighter(p: number[]) {
  return {
    pos: { x: p[0], y: p[1], z: p[2] },
    vel: { x: p[3], y: p[4], z: p[5] },
    yaw: p[6],
    pitch: p[7],
    hp: p[8],
    gun: ITEMS[p[9]] as GunId,
    respawn: p[10],
    score: p[11],
    falls: p[12],
    grounded: (p[13] & 1) > 0,
    flying: (p[13] & 2) > 0,
    dashTime: p[13] & 4 ? 0.1 : 0,
    away: (p[13] & 8) > 0,
    powers: { shield: p[14], jetpack: p[15], double: p[16], magnet: p[17] },
  };
}

export const packRocket = (r: Rocket, owners: Fighter[]): number[] => [
  r.id,
  ITEMS.indexOf(r.gun),
  owners.findIndex((f) => f.id === r.owner),
  ...[r.pos.x, r.pos.y, r.pos.z].map((n) => round(n, 100)),
  ...[r.vel.x, r.vel.y, r.vel.z].map((n) => round(n, 20)),
  round(r.age, 100),
  flag(r.strong, 1),
  r.shot,
];
export const unpackRocket = (p: number[], owners: Fighter[]): Rocket => ({
  id: p[0],
  gun: ITEMS[p[1]] as GunId,
  owner: owners[p[2]]?.id ?? '',
  pos: { x: p[3], y: p[4], z: p[5] },
  vel: { x: p[6], y: p[7], z: p[8] },
  age: p[9],
  bounces: 0,
  strong: p[10] > 0,
  shot: p[11],
});

export const packDrop = (d: Drop): number[] => [
  d.id,
  ITEMS.indexOf(d.item),
  ...[d.pos.x, d.pos.y, d.pos.z].map((n) => round(n, 100)),
  flag(d.landed, 1) + flag(d.pulled, 2),
];
export const unpackDrop = (p: number[]): Drop => ({
  id: p[0],
  item: ITEMS[p[1]],
  pos: { x: p[2], y: p[3], z: p[4] },
  landed: (p[5] & 1) > 0,
  pulled: (p[5] & 2) > 0,
  life: 1,
});

export function ownState(f: Fighter): OwnState {
  const { pos, vel, yaw, pitch, hp, score, falls, gun, ammo, powers, flying, shots, cool } = f;
  const { dashTime, dashCool, safe, respawn, grounded } = f;
  const timers = { cool, dashTime, dashCool, safe, respawn };
  // JSON has no Infinity, so -1 means "never runs out"
  const count = ammo === Infinity ? -1 : ammo;
  return { pos, vel, yaw, pitch, hp, score, falls, gun, ammo: count, powers, flying, shots, grounded, ...timers };
}

export function packEvent(e: GameEvent): WireEvent {
  if (e.type === 'exploded')
    return { ...e, blocks: e.blocks.map((b) => b.index), fallen: e.fallen.map((b) => b.index) };
  return e.type === 'edgeFell' ? { type: 'edgeFell', radius: e.radius } : e;
}

export function packBlocks(blocks: Uint8Array): string {
  const bits = new Uint8Array(Math.ceil(blocks.length / 8));
  blocks.forEach((kind, i) => (bits[i >> 3] |= flag(kind > 0, 1 << (i & 7))));
  let text = '';
  for (const byte of bits) text += String.fromCharCode(byte);
  return btoa(text);
}
/** Removes the blocks that are gone from a new arena */
export function unpackBlocks(packed: string, blocks: Uint8Array): void {
  const text = atob(packed);
  for (let i = 0; i < blocks.length; i++) if (!((text.charCodeAt(i >> 3) >> (i & 7)) & 1)) blocks[i] = 0;
}

/** Controls travel as five numbers. Both sides use the rounded values, so they calculate the same thing. */
export function roundInput(input: Input): Input {
  const side = (n: number) => round(Math.max(-1, Math.min(1, n)), 100);
  const { jump, dash, fire } = input;
  const [yaw, pitch] = [round(input.yaw, 10000), round(input.pitch, 10000)];
  return { forward: side(input.forward), right: side(input.right), yaw, pitch, jump, dash, fire };
}
export function packInputs(first: number, list: Input[]): string {
  const rows = list.map((i) => [
    i.forward,
    i.right,
    i.yaw,
    i.pitch,
    flag(i.jump, 1) + flag(i.dash, 2) + flag(i.fire, 4),
  ]);
  return JSON.stringify({ t: 'input', first, list: rows });
}

/** Letters, numbers and a few signs. Everything else is taken out. */
export function cleanName(name: unknown): string {
  if (typeof name !== 'string') return '';
  const clean = name.normalize('NFC').replace(/[^\p{L}\p{N} _.-]/gu, '');
  return [...clean.replace(/\s+/g, ' ').trim()].slice(0, NAME_LENGTH).join('').trim();
}
export function cleanCode(code: unknown): string {
  const clean = typeof code === 'string' ? code.trim().toUpperCase() : '';
  return clean.length === 4 && [...clean].every((letter) => CODE_LETTERS.includes(letter)) ? clean : '';
}

/** Turns text from a browser into a message, or null when anything about it is wrong */
export function readClientMessage(text: string): ClientMessage | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;

  if (m.t === 'join') {
    const mode = m.mode === 'create' || m.mode === 'join' ? m.mode : 'quick';
    const token = typeof m.token === 'string' && m.token.length < 64 ? m.token : '';
    const ticket = typeof m.ticket === 'string' && m.ticket.length < 600 ? m.ticket : '';
    const [name, code] = [cleanName(m.name), cleanCode(m.code)];
    const { fighter, skin } = safeChoice(m.fighter, m.skin);
    const [bots, arena] = [cleanBots(m.bots), cleanArena(m.arena)];
    return { t: 'join', v: Number(m.v), name, fighter, skin, mode, code, bots, arena, token, ticket };
  }

  if (m.t !== 'input' || !Number.isSafeInteger(m.first) || (m.first as number) < 1) return null;
  if (!Array.isArray(m.list) || m.list.length === 0 || m.list.length > MOST_INPUTS) return null;
  const list: Input[] = [];
  for (const row of m.list as unknown[]) {
    if (!Array.isArray(row) || row.length !== 5 || !row.every((n) => Number.isFinite(n))) return null;
    const [forward, right, yaw, pitch, keys] = row as number[];
    if (Math.abs(yaw) > 100000) return null;
    const pressed = { jump: (keys & 1) > 0, dash: (keys & 2) > 0, fire: (keys & 4) > 0 };
    list.push(roundInput({ forward, right, yaw, pitch, ...pressed }));
  }
  return { t: 'input', first: m.first as number, list };
}
