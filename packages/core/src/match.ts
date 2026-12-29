import { Arena, MIDDLE, SIZE } from './arena.ts';
import type { ArenaId } from './arenas.ts';
import { thinkBot, type BotMind } from './bots.ts';
import { moveFighter } from './movement.ts';
import { isPower, noPowers, POWER_IDS, POWERS, type ItemId, type PowerId } from './powers.ts';
import { Rng } from './rng.ts';
import type { Barrel, Drop, Fighter, GameEvent, Heart, Input, Rocket, Skill, Vec3 } from './types.ts';
import { DROP_GUNS, gunOf, type GunId } from './weapons.ts';

/** Length of one tick in seconds. The match always moves in equal steps. */ export const TICK = 1 / 60;
export const RULES = {
  matchTime: 180, goal: 10, health: 100, respawnTime: 2.4, safeTime: 1.5,
  /** A push counts for this many seconds if you then fall off */ creditTime: 5,
  selfDamage: 0.3, fallHeight: -14, maxDrops: 6, dropWait: [4, 7] as const, dropLife: 40,
  maxPowers: 2, powerWait: [9, 14] as const, doubleDamage: 2, magnetReach: 14, magnetSpeed: 13,
  barrelRadius: 3.2, barrelDamage: 70, barrelFuse: 0.14, barrelWait: 25,
  heal: 50, heartWait: 15,
  /** The edge starts to fall with this much time left, or when somebody is this close to winning */ edgeTime: 45, edgeGoal: 2,
  edgeSteps: [23, 19, 16, 13, 11] as const, edgeWarning: 3, edgeWait: 5,
};
export const NO_INPUT: Input = { forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, dash: false, fire: false };

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const lookDirection = (yaw: number, pitch: number): Vec3 => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });

/** The point beside a player's head that the camera looks past. The camera and the aim both use it. */
export function shoulder(f: Fighter, arena: Arena): Vec3 {
  const head = { x: f.pos.x, y: f.pos.y + 1.75, z: f.pos.z }, side = { x: Math.cos(f.yaw), y: 0, z: -Math.sin(f.yaw) };
  const room = Math.min(0.85, Math.max(0, arena.ray(head, side, 1.1, 0.1) - 0.25));
  return { x: head.x + side.x * room, y: head.y + 0.2, z: head.z + side.z * room };
}

export type Player = { id: string; name: string; isBot: boolean; skill?: Skill; away?: boolean };

/** One whole match. It knows nothing about screens or networks. */
export class Match {
  arena: Arena;
  fighters: Fighter[];
  rockets: Rocket[] = [];
  drops: Drop[] = [];
  barrels: Barrel[] = [];
  hearts: Heart[] = [];
  /** Ground outside this square is gone, or about to go */ safeRadius = SIZE;
  protected edge = { step: 0, warned: false, timer: -1 };
  timeLeft = RULES.matchTime;
  over = false;
  rng: Rng;
  private minds = new Map<string, BotMind>();
  protected events: GameEvent[] = [];
  private nextDrop = 1;
  private lastGun: GunId | null = null;
  private nextPower = 7;
  private lastPower: PowerId | null = null;
  protected ids = 1;

  constructor(options: { seed: number; players: Player[]; arena?: ArenaId }) {
    this.arena = new Arena(options.arena);
    this.rng = new Rng(options.seed);
    this.fighters = options.players.map((p) => ({ skill: 'normal' as const, away: false, ...p, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, hp: 0, score: 0, falls: 0, gun: 'boomer', ammo: Infinity, powers: noPowers(), flying: false, shots: 0, cool: 0, dashTime: 0, dashCool: 0, safe: 0, respawn: 1, grounded: false, blocked: false, lastHitBy: null, lastHitAge: 99 }));
    for (const [x, z] of this.arena.plan.barrels) for (const [X, Z] of [[x, z], [SIZE - x, SIZE - z]]) this.barrels.push({ id: this.ids++, pos: { x: X, y: this.arena.top(X, Z), z: Z }, fuse: -1, respawn: 0, litBy: null });
    for (const [x, z] of this.arena.plan.hearts) for (const [X, Z] of [[x, z], [SIZE - x, SIZE - z]]) this.hearts.push({ id: this.ids++, pos: { x: X, y: this.arena.top(X, Z), z: Z }, respawn: 0 });
    for (const f of this.fighters) if (!f.away) this.spawn(f);
  }

  fighter(id: string | null): Fighter | undefined { return this.fighters.find((f) => f.id === id); }

  /**
   * Moves the whole match forward by one tick, and returns what happened.
   * The server can give a list for people: their controls arrive unevenly, so one tick can use none or several.
   */
  step(inputs: Record<string, Input | Input[]> = {}): GameEvent[] {
    this.events = [];
    if (!this.over) { this.timeLeft = Math.max(0, this.timeLeft - TICK); if (this.timeLeft === 0) this.finish(); }
    for (const f of this.fighters) {
      const given = inputs[f.id];
      if (Array.isArray(given) && !f.isBot && f.respawn === 0) for (const input of given) { if (f.respawn === 0) this.stepFighter(f, input); }
      else this.stepFighter(f, Array.isArray(given) ? given.at(-1) : given);
    }
    for (const r of [...this.rockets]) this.stepRocket(r);
    this.stepEdge(); this.stepBarrels(); this.stepHearts(); this.stepDrops();
    return this.events;
  }

  /** Best first. With the same score, fewer falls is better. */
  standings(): Fighter[] {
    return this.fighters.filter((f) => !f.away).sort((a, b) => b.score - a.score || a.falls - b.falls);
  }

  /** A new player takes over this fighter and starts at a new place */
  comeBack(f: Fighter): void { f.away = false; this.spawn(f); }

  /** Takes a fighter out of the match, until comeBack() */
  leave(f: Fighter): void { Object.assign(f, { away: true, hp: 0, respawn: 1, flying: false, powers: noPowers(), vel: { x: 0, y: 0, z: 0 } }); }

  giveGun(f: Fighter, gun: GunId): void { f.gun = gun; f.ammo = gunOf(gun).ammo; }

  givePower(f: Fighter, power: PowerId): void { f.powers[power] = POWERS[power].full; }

  dropGun(gun?: GunId, at?: { x: number; z: number }): Drop {
    const id = gun ?? this.rng.pick(DROP_GUNS.filter((g) => g !== this.lastGun)); this.lastGun = id;
    const drop = this.drop(id, at); this.events.push({ type: 'gunDropped', gun: id, pos: { ...drop.pos } });
    return drop;
  }

  dropPower(power?: PowerId, at?: { x: number; z: number }): Drop {
    const id = power ?? this.rng.pick(POWER_IDS.filter((p) => p !== this.lastPower)); this.lastPower = id;
    const drop = this.drop(id, at); this.events.push({ type: 'powerDropped', power: id, pos: { ...drop.pos } });
    return drop;
  }

  /** Lets something fall, at a free place if none is given */
  private drop(item: ItemId, at?: { x: number; z: number }): Drop {
    let x = at?.x ?? 0, z = at?.z ?? 0;
    if (!at) for (let i = 0; i < 60; i++) { x = this.rng.range(5, SIZE - 5); z = this.rng.range(5, SIZE - 5); if (this.arena.top(x, z) > 0 && Arena.fromMiddle(x, z) < this.safeRadius - 1 && this.drops.every((d) => Math.hypot(d.pos.x - x, d.pos.z - z) > 8)) break; }
    const drop: Drop = { id: this.ids++, item, pos: { x, y: 30, z }, landed: false, life: RULES.dropLife, pulled: false };
    this.drops.push(drop);
    return drop;
  }

  /** Blows something up: breaks blocks, pushes and hurts fighters, lights barrels. */
  explode(pos: Vec3, radius: number, damage: number, by: string | null, rocket?: { id: number; shot: number }): void {
    const blocks = this.arena.blast(pos, radius, this.rng);
    this.events.push({ type: 'exploded', pos: { ...pos }, radius, by, rocket, blocks, fallen: blocks.length ? this.arena.dropLoose() : [] });
    const reach = radius * 1.45;
    for (const b of this.barrels) if (b.respawn === 0 && b.fuse < 0 && distance(pos, { ...b.pos, y: b.pos.y + 0.6 }) < reach) { b.fuse = RULES.barrelFuse; b.litBy = by; }
    for (const f of this.fighters) {
      if (f.respawn > 0) continue;
      const away = { x: f.pos.x - pos.x, y: f.pos.y + 0.8 - pos.y, z: f.pos.z - pos.z }, far = Math.max(0, Math.hypot(away.x, away.y, away.z) - 0.5);
      if (far > reach) continue;
      const strength = 1 - (far / reach) * 0.75, push = unit(away), own = f.id === by, power = strength * (own ? 17 : 12) * (0.7 + radius * 0.13);
      push.y = Math.max(push.y, 0.35);
      f.vel = add(f.vel, push, power); f.grounded = false;
      this.hurt(f, damage * strength * (own ? RULES.selfDamage : 1), by, pos);
    }
  }

  private hurt(f: Fighter, damage: number, by: string | null, from: Vec3): void {
    if (f.safe > 0 || f.respawn > 0) return;
    if (by && by !== f.id) { f.lastHitBy = by; f.lastHitAge = 0; }
    const blocked = Math.min(f.powers.shield, damage);
    if (blocked > 0) {
      f.powers.shield -= blocked; damage -= blocked; this.events.push({ type: 'blocked', target: f.id, by, damage: blocked, from: { ...from } });
      if (f.powers.shield === 0) this.events.push({ type: 'powerEnded', power: 'shield', id: f.id });
      if (damage <= 0) return;
    }
    f.hp -= damage;
    this.events.push({ type: 'hit', target: f.id, by, damage, from: { ...from } });
    if (f.hp <= 0) this.knockOut(f, by, false);
  }

  private knockOut(f: Fighter, by: string | null, fell: boolean): void {
    const credit = by && by !== f.id ? by : f.lastHitAge < RULES.creditTime ? f.lastHitBy : null;
    f.respawn = RULES.respawnTime; f.hp = 0; f.powers = noPowers(); f.flying = false;
    this.events.push({ type: 'knockout', target: f.id, by: credit, fell, pos: { ...f.pos } });
    if (this.over) return;
    f.falls++;
    const winner = this.fighter(credit);
    if (winner) { winner.score++; if (winner.score >= RULES.goal) this.finish(); } else f.score = Math.max(0, f.score - 1);
  }

  private finish(): void { this.over = true; this.events.push({ type: 'over', winner: (this.standings()[0] ?? this.fighters[0]).id }); }

  private spawn(f: Fighter): void {
    f.pos = this.findSpawn(); f.vel = { x: 0, y: 0, z: 0 }; f.hp = RULES.health; f.respawn = 0; f.safe = RULES.safeTime; f.cool = 0; f.lastHitBy = null; f.lastHitAge = 99;
    f.yaw = Math.atan2(f.pos.x - MIDDLE, f.pos.z - MIDDLE); f.pitch = 0; this.giveGun(f, 'boomer'); this.events.push({ type: 'spawned', id: f.id });
  }

  /** Tries some random places and takes the one farthest from everybody else. */
  private findSpawn(): Vec3 {
    let best = { x: MIDDLE, y: Math.max(9, this.arena.top(MIDDLE, MIDDLE) + 0.05), z: MIDDLE }, bestRoom = -1;
    const reach = Math.min(MIDDLE - 4, this.safeRadius - 1);
    for (let i = 0; i < 24; i++) {
      const x = MIDDLE + this.rng.range(-reach, reach), z = MIDDLE + this.rng.range(-reach, reach), y = this.arena.top(x, z), p = { x, y: y + 0.05, z };
      if (y < 1 || y > 7 || Arena.fromMiddle(x, z) > this.safeRadius - 1 || this.arena.touches(p, 0.5, 1.9)) continue;
      const room = Math.min(60, ...this.fighters.filter((f) => f.respawn === 0).map((f) => distance(f.pos, p)), ...this.barrels.filter((b) => !b.respawn).map((b) => distance(b.pos, p) * 4));
      if (room > bestRoom) { bestRoom = room; best = p; }
    }
    return best;
  }

  private stepFighter(f: Fighter, given: Input | undefined): void {
    if (f.away) return;
    if (f.respawn > 0) { f.respawn = Math.max(0, f.respawn - TICK); if (f.respawn === 0) this.spawn(f); return; }
    let input = given ?? { ...NO_INPUT, yaw: f.yaw, pitch: f.pitch };
    if (f.isBot) { let mind = this.minds.get(f.id); if (!mind) this.minds.set(f.id, (mind = { retarget: 0, target: null, side: 1, sideTime: 0, hop: false, leap: false, stuck: 0, wait: 1, miss: { x: 0, y: 0, z: 0 } })); input = thinkBot(this, f, mind, TICK); }
    if (this.over) input = { ...NO_INPUT, yaw: input.yaw, pitch: input.pitch };
    this.drive(f, input, this.events);
    if (f.pos.y < RULES.fallHeight) { this.knockOut(f, null, true); return; }
    const gun = input.fire ? this.trigger(f) : null;
    if (gun) { const shot = this.launch(f, gun); this.rockets.push(...shot.rockets); this.events.push(shot.event); }
  }

  /** Everything a fighter does alone: timers, running, jumping and flying. A browser repeats this to move its own fighter at once. */
  protected drive(f: Fighter, input: Input, events: GameEvent[]): void {
    f.yaw = input.yaw; f.pitch = Math.max(-1.25, Math.min(1.1, input.pitch));
    f.safe = Math.max(0, f.safe - TICK); f.cool = Math.max(0, f.cool - TICK); f.lastHitAge += TICK;
    for (const power of ['double', 'magnet'] as const) if (f.powers[power] > 0) {
      f.powers[power] = Math.max(0, f.powers[power] - TICK); if (f.powers[power] === 0) events.push({ type: 'powerEnded', power, id: f.id });
    }
    moveFighter(f, input, this.arena, TICK, events);
    for (const b of this.barrels) { // barrels are solid
      const dx = f.pos.x - b.pos.x, dz = f.pos.z - b.pos.z, d = Math.hypot(dx, dz);
      if (b.respawn > 0 || d > 0.78 || d === 0 || f.pos.y > b.pos.y + 1.2 || f.pos.y + 1.7 < b.pos.y) continue;
      const moved = { x: b.pos.x + (dx / d) * 0.78, y: f.pos.y, z: b.pos.z + (dz / d) * 0.78 }; if (!this.arena.touches(moved, 0.36, 1.72)) f.pos = moved;
    }
  }

  /** Takes one shot out of the gun. Null when it is not ready yet. */
  protected trigger(f: Fighter): GunId | null {
    if (f.cool > 0) return null;
    const id = f.gun; f.cool = gunOf(id).rate; f.safe = 0; f.shots++; f.ammo--; if (f.ammo <= 0) this.giveGun(f, 'boomer');
    return id;
  }

  /** Where rockets go. People aim through the camera beside the shoulder, so we find what is under their crosshair. */
  private aim(f: Fighter, muzzle: Vec3): Vec3 {
    const look = lookDirection(f.yaw, f.pitch); if (f.isBot) return look;
    const start = add(shoulder(f, this.arena), look, 0.6); let far = this.arena.ray(start, look, 90, 0.1);
    for (const o of this.fighters) {
      if (o === f || o.respawn > 0) continue;
      const to = { x: o.pos.x - start.x, y: o.pos.y + 0.9 - start.y, z: o.pos.z - start.z }, along = dot(to, look);
      if (along > 0 && along < far && distance(to, add({ x: 0, y: 0, z: 0 }, look, along)) < 0.85) far = along;
    }
    const goal = add(start, look, far);
    return unit({ x: goal.x - muzzle.x, y: goal.y - muzzle.y, z: goal.z - muzzle.z });
  }

  /** The rockets of one shot */
  protected launch(f: Fighter, id: GunId): { rockets: Rocket[]; event: GameEvent } {
    const rockets: Rocket[] = [], gun = gunOf(id); let muzzle: Vec3 = { x: f.pos.x + Math.cos(f.yaw) * 0.38, y: f.pos.y + 1.2, z: f.pos.z - Math.sin(f.yaw) * 0.38 };
    const dir = this.aim(f, muzzle), tip = add(muzzle, dir, 1.05); if (!this.arena.solid(tip.x, tip.y, tip.z)) muzzle = tip;
    const count = gun.count ?? 1, spread = gun.spread ?? 0;
    for (let i = 0; i < count; i++) {
      let d = dir;
      if (count > 1) { const a = (i - (count - 1) / 2) * spread, c = Math.cos(a), s = Math.sin(a); d = { x: dir.x * c + dir.z * s, y: dir.y, z: dir.z * c - dir.x * s }; }
      else if (spread) d = unit({ x: dir.x + this.rng.range(-spread, spread), y: dir.y + this.rng.range(-spread, spread), z: dir.z + this.rng.range(-spread, spread) });
      rockets.push({ id: this.ids++, gun: id, owner: f.id, pos: { ...muzzle }, vel: { x: d.x * gun.speed, y: d.y * gun.speed + (gun.gravity ? 4 : 0), z: d.z * gun.speed }, age: 0, bounces: gun.bounces ?? 0, strong: f.powers.double > 0, shot: f.shots * 8 + i });
    }
    return { rockets, event: { type: 'fired', by: f.id, gun: id, pos: muzzle, dir } };
  }

  private stepRocket(r: Rocket): void {
    const gun = gunOf(r.gun); r.age += TICK; let boom = r.age > (gun.bounces ? 3.2 : 4);
    if (gun.homing && r.age > 0.12) this.steer(r, gun.homing, gun.speed);
    if (gun.gravity) r.vel.y -= gun.gravity * TICK;
    const pieces = Math.max(1, Math.ceil((Math.hypot(r.vel.x, r.vel.y, r.vel.z) * TICK) / 0.25)), part = TICK / pieces;
    for (let i = 0; i < pieces && !boom; i++) {
      for (const axis of ['x', 'y', 'z'] as const) {
        r.pos[axis] += r.vel[axis] * part; if (!this.arena.solid(r.pos.x, r.pos.y, r.pos.z)) continue;
        if (r.bounces === 0) { boom = true; break; }
        r.pos[axis] -= r.vel[axis] * part; r.vel[axis] *= -0.78;
        if (Math.abs(r.vel[axis]) > 2) { r.bounces--; this.events.push({ type: 'bounced', pos: { ...r.pos } }); }
      }
      for (const f of this.fighters) if (f.respawn === 0 && (f.id !== r.owner || r.age > 0.5) && this.near(r.pos, f.pos, 0.62, 1.95)) boom = true;
      for (const b of this.barrels) if (b.respawn === 0 && this.near(r.pos, b.pos, 0.6, 1.3)) boom = true;
    }
    if (!boom && r.pos.y > -16) return;
    this.rockets.splice(this.rockets.indexOf(r), 1); if (boom) this.explode(r.pos, gun.radius, gun.damage * (r.strong ? RULES.doubleDamage : 1), r.owner, { id: r.id, shot: r.shot });
  }

  private near(p: Vec3, feet: Vec3, width: number, height: number): boolean { return Math.hypot(p.x - feet.x, p.z - feet.z) < width && p.y > feet.y - 0.1 && p.y < feet.y + height; }

  private steer(r: Rocket, turn: number, speed: number): void {
    const now = unit(r.vel); let best = 0.35, goal: Vec3 | null = null;
    for (const f of this.fighters) {
      if (f.id === r.owner || f.respawn > 0) continue;
      const to = { x: f.pos.x - r.pos.x, y: f.pos.y + 0.9 - r.pos.y, z: f.pos.z - r.pos.z }, far = Math.hypot(to.x, to.y, to.z), way = unit(to), fit = dot(way, now) - far * 0.012;
      if (far < 36 && fit > best) { best = fit; goal = way; }
    }
    if (!goal) return; const k = Math.min(1, turn * TICK), next = unit({ x: now.x + (goal.x - now.x) * k, y: now.y + (goal.y - now.y) * k, z: now.z + (goal.z - now.z) * k });
    r.vel = { x: next.x * speed, y: next.y * speed, z: next.z * speed };
  }

  /** Near the end, the arena falls away from the outside in. */
  private stepEdge(): void {
    const e = this.edge; if (this.over || e.step >= RULES.edgeSteps.length) return;
    if (e.timer < 0) { if (this.timeLeft > RULES.edgeTime && this.fighters.every((f) => f.score < RULES.goal - RULES.edgeGoal)) return; e.timer = 0; }
    e.timer = Math.max(0, e.timer - TICK); if (e.timer > 0) return;
    const radius = RULES.edgeSteps[e.step];
    if (!e.warned) { e.warned = true; e.timer = RULES.edgeWarning; this.safeRadius = radius; this.events.push({ type: 'edgeWarning', radius }); return; }
    e.warned = false; e.step++; e.timer = RULES.edgeWait; this.events.push({ type: 'edgeFell', radius, fallen: this.arena.cutEdge(radius) });
  }

  private stepHearts(): void {
    for (const h of this.hearts) {
      const top = this.arena.top(h.pos.x, h.pos.z); if (top < 0) { h.respawn = Infinity; continue; }
      if (h.respawn > 0) { h.respawn = Math.max(0, h.respawn - TICK); if (h.respawn === 0) h.pos.y = top; continue; }
      h.pos.y = Math.max(top, h.pos.y - 14 * TICK);
      const f = this.fighters.find((o) => o.respawn === 0 && o.hp < RULES.health && Math.hypot(o.pos.x - h.pos.x, o.pos.z - h.pos.z) < 1.1 && Math.abs(o.pos.y - h.pos.y) < 1.6);
      if (f) { f.hp = Math.min(RULES.health, f.hp + RULES.heal); h.respawn = RULES.heartWait; this.events.push({ type: 'healed', id: f.id, pos: { ...h.pos } }); }
    }
  }

  private stepBarrels(): void {
    for (const b of this.barrels) {
      if (this.arena.top(b.pos.x, b.pos.z) < 0) { b.respawn = Infinity; continue; }
      if (b.respawn > 0) { b.respawn = Math.max(0, b.respawn - TICK); if (b.respawn === 0) b.pos.y = this.arena.top(b.pos.x, b.pos.z); continue; }
      b.pos.y = Math.max(this.arena.top(b.pos.x, b.pos.z), b.pos.y - 14 * TICK);
      if (b.fuse < 0) continue;
      b.fuse = Math.max(0, b.fuse - TICK); if (b.fuse > 0) continue;
      const by = b.litBy; b.fuse = -1; b.litBy = null; b.respawn = RULES.barrelWait; this.explode({ x: b.pos.x, y: b.pos.y + 0.6, z: b.pos.z }, RULES.barrelRadius, RULES.barrelDamage, by);
    }
  }

  /** The closest fighter whose magnet reaches this. It never swaps a special gun that still has shots. */
  private puller(d: Drop): Fighter | undefined {
    const near = this.fighters.filter((f) => f.respawn === 0 && f.powers.magnet > 0 && (isPower(d.item) || f.gun === 'boomer') && distance(f.pos, d.pos) < RULES.magnetReach);
    return near.sort((a, b) => distance(a.pos, d.pos) - distance(b.pos, d.pos))[0];
  }

  private stepDrops(): void {
    this.nextDrop -= TICK;
    this.nextPower -= TICK; const powers = this.drops.filter((d) => isPower(d.item)).length;
    if (this.nextPower <= 0 && !this.over && powers < RULES.maxPowers) { this.nextPower = this.rng.range(RULES.powerWait[0], RULES.powerWait[1]); this.dropPower(); }
    if (this.nextDrop <= 0 && !this.over && this.drops.length - powers < RULES.maxDrops) { this.nextDrop = this.rng.range(RULES.dropWait[0], RULES.dropWait[1]); this.dropGun(); }
    for (const d of [...this.drops]) {
      const rest = this.arena.top(d.pos.x, d.pos.z) + 0.95; if (rest < 0) d.life = 0;
      const puller = this.puller(d); d.pulled = !!puller;
      if (puller) { // straight to the chest, also through walls
        const to = { x: puller.pos.x - d.pos.x, y: puller.pos.y + 0.9 - d.pos.y, z: puller.pos.z - d.pos.z }, far = Math.hypot(to.x, to.y, to.z);
        d.pos = add(d.pos, unit(to), Math.min(far, RULES.magnetSpeed * TICK)); d.landed = true;
      } else if (d.pos.y > rest + 0.01) d.pos.y = Math.max(rest, d.pos.y - TICK * (d.landed ? 12 : 7.5)); else { d.landed = true; d.life -= TICK; }
      const f = this.fighters.find((o) => o.respawn === 0 && Math.hypot(o.pos.x - d.pos.x, o.pos.z - d.pos.z) < 1.25 && Math.abs(o.pos.y + 0.8 - d.pos.y) < 1.7);
      if (f && isPower(d.item)) { this.givePower(f, d.item); this.events.push({ type: 'powerTaken', power: d.item, by: f.id, pos: { ...d.pos } }); }
      else if (f && !isPower(d.item)) { this.giveGun(f, d.item); f.cool = Math.max(f.cool, 0.2); this.events.push({ type: 'gunTaken', gun: d.item, by: f.id, pos: { ...d.pos } }); }
      if (f || d.life <= 0) this.drops.splice(this.drops.indexOf(d), 1);
    }
  }
}
