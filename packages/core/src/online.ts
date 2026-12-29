// A match that really happens on the server, as one player sees it. The game screen uses it like a normal match.
//
// - Your own fighter moves at once. When the server answers, we take its position and repeat the controls it has not
//   seen yet. If the result is different, the picture slides to the right place instead of jumping.
// - Everybody else is drawn a moment in the past, between two updates that already arrived.
// - Your own rockets start at once, and then slide onto the path of the real ones.
import { Match, TICK } from './match.ts';
import {
  packInputs,
  roundInput,
  SNAPSHOT_EVERY,
  unpackBlocks,
  unpackDrop,
  unpackFighter,
  unpackRocket,
  type OwnState,
  type Seat,
  type Snapshot,
  type Welcome,
  type WireEvent,
  type World,
} from './protocol.ts';
import type { Drop, Fighter, GameEvent, Input, Rocket, Vec3 } from './types.ts';
import { gunOf } from './weapons.ts';

type Block = { index: number; kind: number };
/** A rocket of mine that flies before the server has confirmed it */
type Ghost = { rocket: Rocket; seen: boolean; stopped: boolean; offset: Vec3; age: number };

const SEND_EVERY = 2; // ticks
const LEAST_DELAY = SNAPSHOT_EVERY * 2; // ticks that others are drawn in the past
const MOST_DELAY = 24;
const SKIP = 60; // so far behind, for example after another tab was open, we jump to the present
const SNAP_DISTANCE = 6; // blocks. Farther away it is a new place, not a movement.
const GHOST_SPEED = 0.75; // a bit slower, so the real rocket is not too far behind
const CLOSE_GAP = 0.35; // part of its speed that a rocket uses to reach the real one
const GHOST_LIFE = 1.5; // seconds without an answer

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const between = (a: Vec3, b: Vec3, k: number): Vec3 => ({
  x: mix(a.x, b.x, k),
  y: mix(a.y, b.y, k),
  z: mix(a.z, b.z, k),
});
const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const plus = (a: Vec3, b: Vec3, k = 1): Vec3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const size = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
/** The short way round from one direction to another */
const turn = (a: number, b: number, k: number) =>
  a + (((((b - a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI) * k;

export class OnlineMatch extends Match {
  readonly me: Fighter;
  readonly skins = new Map<string, number>();
  /** Milliseconds from pressing a key to the answer of the server */ ping = 0;
  /** How far the last correction moved us, in blocks. For tests. */ correction = 0;

  private send: (text: string) => void;
  /** My fighter without the sliding. This is what we predict with. */ private self: Fighter;
  private slide: Vec3 = { x: 0, y: 0, z: 0 };
  /** Number of the last controls. It goes on in the next match, so late messages never look new. */ sequence: number;
  private waiting: { number: number; input: Input; at: number }[] = [];
  private unsent: Input[] = [];

  private worlds: World[];
  private clock = 0;
  private offset: number | null = null; // the server's tick minus our clock
  private jitter = 0;
  private playing: number; // the tick we are drawing
  private later: { tick: number; event: GameEvent }[] = [];
  private urgent: GameEvent[] = [];
  private ghosts = new Map<number, Ghost>();
  private goneRockets = new Set<number>();

  constructor(welcome: Welcome, send: (text: string) => void, sequence = 0) {
    const players = welcome.roster.map(({ id, name, away }) => ({ id, name, isBot: false, away }));
    super({ seed: 1, players, arena: welcome.arena });
    this.send = send;
    this.sequence = sequence;
    this.events = [];
    unpackBlocks(welcome.blocks, this.arena.blocks);
    this.over = welcome.over;
    this.me = this.fighter(welcome.you)!;
    this.self = structuredClone(this.me);
    this.setRoster(welcome.roster);
    this.worlds = [welcome.world];
    this.playing = welcome.world.tick;
    this.showWorld(welcome.world.tick);
    this.takeOwn(welcome.me);
    this.showMe();
  }

  setRoster(roster: Seat[]): void {
    for (const seat of roster) {
      const fighter = this.fighter(seat.id);
      if (fighter) fighter.name = seat.id === this.me.id ? 'YOU' : seat.name;
      if (fighter && fighter !== this.me) fighter.away = seat.away;
      this.skins.set(seat.id, seat.skin);
    }
  }

  receive(snap: Snapshot): void {
    this.worlds.push(snap);
    if (this.worlds.length > 40) this.worlds.shift();
    this.timeLeft = snap.time;
    this.safeRadius = snap.radius;

    // how far the server's clock is from ours, and how unevenly the updates arrive
    const offset = snap.tick - this.clock;
    if (this.offset === null || Math.abs(offset - this.offset) > SKIP) [this.offset, this.jitter] = [offset, 0];
    this.jitter = mix(this.jitter, Math.abs(offset - this.offset), 0.08);
    this.offset = mix(this.offset, offset, 0.08);

    const events = snap.events.map(([tick, event]) => ({ tick, event: this.unpackEvent(event) }));
    // What happens to me must not wait: I already see my own fighter in the present.
    const mine = new Set(events.filter(({ event }) => this.isMine(event)).map(({ tick }) => tick));
    for (const { tick, event } of events) {
      if (this.isPredicted(event)) continue;
      const now = this.isMine(event) || (event.type === 'exploded' && mine.has(tick));
      if (now) this.urgent.push(event);
      else this.later.push({ tick, event });
      if (now && event.type === 'exploded') this.forget(event);
    }
    this.correct(snap);
  }

  /** One tick in the browser. The rules run on the server, so here we only predict and show. */
  override step(inputs: Record<string, Input | Input[]> = {}): GameEvent[] {
    const given = inputs[this.me.id];
    const events: GameEvent[] = [];
    this.clock++;
    if (given && !Array.isArray(given)) this.control(roundInput(given), events);
    for (const axis of ['x', 'y', 'z'] as const) this.slide[axis] *= 0.86;

    const skipped = this.movePlaying();
    this.showWorld(this.playing);
    this.showMe();
    this.showRockets();
    const due = this.later.filter((e) => e.tick <= this.playing);
    this.later = this.later.filter((e) => e.tick > this.playing);
    for (const { event } of due) {
      if (event.type === 'exploded') this.forget(event);
      if (!skipped || ['over', 'edgeWarning', 'edgeFell'].includes(event.type)) events.push(event);
    }
    events.push(...this.urgent);
    this.urgent = [];
    for (const event of events) if (event.type === 'over') this.over = true;
    // after a jump in time the arena can look different without any explosion to show
    if (skipped)
      events.push({ type: 'exploded', pos: { x: 0, y: -40, z: 0 }, radius: 0.1, by: null, blocks: [], fallen: [] });
    return events;
  }

  // My own fighter

  private control(input: Input, events: GameEvent[]): void {
    this.sequence++;
    this.unsent.push(input);
    if (this.unsent.length >= SEND_EVERY) {
      this.send(packInputs(this.sequence - this.unsent.length + 1, this.unsent));
      this.unsent = [];
    }
    if (this.self.respawn > 0) return;
    this.waiting.push({ number: this.sequence, input, at: performance.now() });
    if (this.waiting.length > 180) this.waiting.shift();
    const gun = this.predict(input, events);
    if (!gun || this.over) return;
    const shot = this.launch({ ...this.self, pos: plus(this.self.pos, this.slide) }, gun);
    events.push(shot.event);
    for (const rocket of shot.rockets) {
      rocket.id = ghostId(rocket.shot);
      this.ghosts.set(rocket.shot, { rocket, seen: false, stopped: false, offset: { x: 0, y: 0, z: 0 }, age: 0 });
    }
  }

  private predict(input: Input, events: GameEvent[]) {
    const still = { ...input, forward: 0, right: 0, jump: false, dash: false, fire: false };
    const allowed = this.over ? still : input;
    this.drive(this.self, allowed, events);
    return allowed.fire ? this.trigger(this.self) : null;
  }

  private correct(snap: Snapshot): void {
    const before = this.self.pos;
    const wasAlive = this.self.respawn === 0;
    const answered = this.waiting.find((w) => w.number === snap.ack);
    if (answered)
      this.ping = Math.round(mix(this.ping || performance.now() - answered.at, performance.now() - answered.at, 0.2));
    this.waiting = this.waiting.filter((w) => w.number > snap.ack);
    this.takeOwn(snap.me);
    if (this.self.respawn > 0) {
      this.waiting = [];
      this.slide = { x: 0, y: 0, z: 0 };
      return;
    }
    for (const { input } of this.waiting) this.predict(input, []);
    const moved = minus(before, this.self.pos);
    this.correction = size(moved);
    this.slide = wasAlive ? plus(this.slide, moved) : { x: 0, y: 0, z: 0 };
    if (size(this.slide) > SNAP_DISTANCE) this.slide = { x: 0, y: 0, z: 0 };
  }

  private takeOwn(state: OwnState): void {
    const ammo = state.ammo < 0 ? Infinity : state.ammo;
    Object.assign(this.self, state, {
      ammo,
      pos: { ...state.pos },
      vel: { ...state.vel },
      powers: { ...state.powers },
    });
  }

  private showMe(): void {
    const { id, name, isBot } = this.me;
    const { self } = this;
    Object.assign(this.me, self, {
      id,
      name,
      isBot,
      pos: plus(self.pos, this.slide),
      vel: { ...self.vel },
      powers: { ...self.powers },
    });
  }

  // Everybody else

  /** Moves the drawn tick forward, a bit faster or slower when needed. True when it had to jump. */
  private movePlaying(): boolean {
    if (this.offset === null) return false;
    const delay = Math.min(MOST_DELAY, LEAST_DELAY + this.jitter * 2.5);
    const goal = this.clock + this.offset - delay;
    const behind = goal - (this.playing + 1);
    if (Math.abs(behind) > SKIP) {
      this.playing = goal;
      return true;
    }
    this.playing += 1 + Math.max(-0.5, Math.min(0.5, behind * 0.08));
    return false;
  }

  /** The two updates around a tick, and how far we are between them */
  private around(tick: number): { a: World; b: World; k: number } {
    const i = this.worlds.findIndex((w) => w.tick > tick);
    if (i === 0) return { a: this.worlds[0], b: this.worlds[0], k: 0 };
    if (i < 0) return { a: this.worlds.at(-1)!, b: this.worlds.at(-1)!, k: 0 };
    const [a, b] = [this.worlds[i - 1], this.worlds[i]];
    return { a, b, k: (tick - a.tick) / (b.tick - a.tick) };
  }

  private showWorld(tick: number): void {
    const { a, b, k } = this.around(tick);
    // when updates are late, everybody keeps running for a tenth of a second
    const late = a === b ? Math.max(0, Math.min(6, tick - a.tick)) * TICK : 0;
    this.fighters.forEach((f, i) => {
      if (f.id === this.me.id) return;
      const [from, to] = [unpackFighter(a.fighters[i]), unpackFighter(b.fighters[i])];
      const jumped = from.respawn > 0 !== to.respawn > 0 || size(minus(from.pos, to.pos)) > SNAP_DISTANCE;
      const pos = jumped ? from.pos : between(from.pos, to.pos, k);
      const [yaw, pitch] = [turn(from.yaw, to.yaw, k), mix(from.pitch, to.pitch, k)];
      Object.assign(f, from, {
        yaw,
        pitch,
        pos: plus(pos, { ...from.vel, y: 0 }, late),
        vel: between(from.vel, to.vel, k),
      });
    });

    const nextDrops = new Map(b.drops.map((d) => [d[0], unpackDrop(d)]));
    this.drops = a.drops.map(unpackDrop).map((d): Drop => {
      const next = nextDrops.get(d.id);
      return next ? { ...d, pos: between(d.pos, next.pos, k) } : d;
    });
    this.hearts.forEach((h, i) => {
      h.respawn = a.hearts[i][0];
      h.pos.y = a.hearts[i][1];
    });
    this.barrels.forEach((barrel, i) => {
      [barrel.respawn, barrel.pos.y] = a.barrels[i];
      barrel.fuse = a.barrels[i][2] ? 0.1 : -1;
    });
  }

  private showRockets(): void {
    const { a, b, k } = this.around(this.playing);
    const next = new Map(b.rockets.map((r) => [r[0], unpackRocket(r, this.fighters)]));
    const shown: Rocket[] = [];
    for (const packed of a.rockets) {
      const from = unpackRocket(packed, this.fighters);
      const to = next.get(from.id);
      const seconds = (this.playing - a.tick) * TICK;
      shown.push({
        ...from,
        age: from.age + seconds,
        pos: to ? between(from.pos, to.pos, k) : plus(from.pos, from.vel, seconds),
      });
    }
    // fired between the two updates: go back along its path
    const old = new Set(a.rockets.map((r) => r[0]));
    for (const rocket of next.values()) {
      const seconds = (this.playing - b.tick) * TICK;
      if (old.has(rocket.id) || rocket.age + seconds < 0) continue;
      shown.push({ ...rocket, age: rocket.age + seconds, pos: plus(rocket.pos, rocket.vel, seconds) });
    }

    this.moveGhosts();
    this.rockets = shown.filter((r) => !this.goneRockets.has(r.id));
    for (const rocket of this.rockets) {
      const ghost = rocket.owner === this.me.id ? this.ghosts.get(rocket.shot) : undefined;
      if (rocket.owner === this.me.id) rocket.id = ghostId(rocket.shot);
      if (!ghost) continue;
      if (!ghost.seen) [ghost.seen, ghost.offset] = [true, minus(ghost.rocket.pos, rocket.pos)];
      rocket.pos = plus(rocket.pos, ghost.offset);
      ghost.rocket.pos = rocket.pos;
      ghost.age = 0;
      // close the gap with an even speed, so the rocket never seems to stop
      const gap = size(ghost.offset);
      const step = gunOf(rocket.gun).speed * TICK * CLOSE_GAP;
      ghost.offset = gap > step ? plus(ghost.offset, ghost.offset, -step / gap) : { x: 0, y: 0, z: 0 };
    }
    for (const ghost of this.ghosts.values()) if (!ghost.seen) this.rockets.push(ghost.rocket);
    if (this.goneRockets.size > 300) this.goneRockets = new Set([...this.goneRockets].slice(-100));
  }

  private moveGhosts(): void {
    for (const [shot, ghost] of this.ghosts) {
      const { rocket } = ghost;
      ghost.age += TICK;
      if (ghost.age > GHOST_LIFE) this.ghosts.delete(shot);
      if (ghost.seen || ghost.stopped) continue;
      rocket.age += TICK;
      rocket.vel.y -= (gunOf(rocket.gun).gravity ?? 0) * TICK * GHOST_SPEED;
      const pos = plus(rocket.pos, rocket.vel, TICK * GHOST_SPEED);
      ghost.stopped = this.arena.solid(pos.x, pos.y, pos.z);
      if (!ghost.stopped) rocket.pos = pos;
    }
  }

  private forget({ rocket, by }: Extract<GameEvent, { type: 'exploded' }>): void {
    if (!rocket) return;
    this.goneRockets.add(rocket.id);
    if (by === this.me.id) this.ghosts.delete(rocket.shot);
  }

  // Events

  private unpackEvent(e: WireEvent): GameEvent {
    if (e.type === 'edgeFell') return { ...e, fallen: this.arena.cutEdge(e.radius) };
    if (e.type !== 'exploded') return e;
    const take = (list: number[]): Block[] =>
      list.map((index) => {
        const kind = this.arena.blocks[index] || 1;
        this.arena.blocks[index] = 0;
        return { index, kind };
      });
    return { ...e, blocks: take(e.blocks), fallen: take(e.fallen) };
  }

  private isMine(e: GameEvent): boolean {
    if ('id' in e) return e.id === this.me.id;
    if ('target' in e) return e.target === this.me.id;
    return (e.type === 'gunTaken' || e.type === 'powerTaken') && e.by === this.me.id;
  }

  /** Things my own browser has already shown */
  private isPredicted(e: GameEvent): boolean {
    if (e.type === 'fired') return e.by === this.me.id;
    if (e.type === 'powerEnded') return e.id === this.me.id && e.power !== 'shield';
    return (e.type === 'jumped' || e.type === 'landed' || e.type === 'dashed') && e.id === this.me.id;
  }
}

/** My rockets keep one name, from the first moment until the explosion */
const ghostId = (shot: number) => -1 - shot;
