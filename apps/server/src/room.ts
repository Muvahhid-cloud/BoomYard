// One arena with five places. People take a place, and bots fight in the empty ones.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  FIGHTERS,
  Match,
  ownState,
  packBlocks,
  packDrop,
  packEvent,
  packFighter,
  packRocket,
  pickArena,
  RULES,
  SNAPSHOT_EVERY,
  TICK,
  type ArenaChoice,
  type Controls,
  type FighterId,
  type Input,
  type Join,
  type RoomBots,
  type ServerMessage,
  type WireEvent,
  type World,
} from '@boomyard/core';
import type { MatchResult, PointsChange, Ticket } from '@boomyard/core/signed';

/** Someone who can receive messages */
export type Client = { send(text: string): void; drop(problem: 'elsewhere'): void };
/** Saves a result. Null when that did not work. */
export type Report = (result: MatchResult) => Promise<Record<string, PointsChange> | null>;
type Queued = { number: number; input: Input };
type Place = {
  id: FighterId;
  token: string;
  /** The account of this player. Null for guests. */ member: string | null;
  name: string;
  skin: number;
  client: Client | null;
  queue: Queued[];
  /** The last controls we used */ ack: number;
  /** How many controls may still be used. It fills up by one each tick, so nobody can run faster than time. */ credit: number;
  /** Ticks without any controls */ silent: number;
  /** Ticks without a connection */ gone: number;
  /** Ticks in this match that were played by the person, not by a bot */ played: number;
};

const seconds = (n: number) => Math.round(n / TICK);
export const ROOM = {
  countdown: 3.2,
  /** Between the end of a match and the next one */ results: 12,
  /** A lost player keeps the place for this long */ keepPlace: seconds(60),
  /** A bot takes over when a player sends nothing for this long */ botAfter: seconds(8),
  /** Late controls up to this many ticks are used at once */ mostCredit: 15,
  longestQueue: 90,
  /** Arena of quick matches */ quickArena: 'random' as ArenaChoice,
};
const CREDIT = 1.03; // a little more than one each tick, so a queue always gets shorter

const tell = (client: Client | null, message: ServerMessage) => client?.send(JSON.stringify(message));

export class Room {
  readonly code: string;
  /** Open rooms are filled by quick match */ readonly open: boolean;
  match!: Match;
  private places = new Map<FighterId, Place>();
  private botSkins = new Map<string, number>();
  private wait = 0;
  private nextMatch = 0;
  private tick = 0;
  private events: [number, WireEvent][] = [];
  private report: Report | null;
  /** Who fights in the empty places */ private bots: RoomBots;
  private arena: ArenaChoice;

  constructor(
    code: string,
    open: boolean,
    report: Report | null = null,
    wish: Partial<Pick<Join, 'bots' | 'arena'>> = {},
  ) {
    this.report = report;
    this.bots = open ? 'normal' : (wish.bots ?? 'normal');
    this.arena = open ? ROOM.quickArena : (wish.arena ?? 'random');
    this.code = code;
    this.open = open;
    this.newMatch();
  }

  get people(): number {
    return [...this.places.values()].filter((p) => p.client).length;
  }
  get full(): boolean {
    return this.places.size === FIGHTERS.length;
  }
  /** One person in a room without bots: they can try the arena, but the time stands still */
  private get waiting(): boolean {
    return this.bots === 'none' && this.places.size < 2;
  }
  /** Nobody is here, and nobody can come back */
  get empty(): boolean {
    return this.places.size === 0;
  }

  /** Gives a new player a place, or an old one the same place again. Null when the room is full. */
  join(join: Join, client: Client, member: Ticket | null = null): FighterId | null {
    const mine = member ? [...this.places.values()].find((p) => p.member === member.id) : undefined;
    // one account has one place, so opening the game twice moves it to the new window
    const old = mine ?? this.placeOf(join.token);
    if (old) {
      if (member && old.member !== member.id) {
        Object.assign(old, { member: member.id, name: member.name, played: 0 });
        this.match.fighter(old.id)!.name = member.name;
        this.tellRoster();
      }
      old.client?.drop('elsewhere');
      Object.assign(old, { client, queue: [], ack: 0, silent: 0, gone: 0, credit: ROOM.mostCredit });
      this.welcome(old);
      return old.id;
    }
    const free = FIGHTERS.filter((f) => !this.places.has(f.id));
    if (free.length === 0) return null;
    const { id } = free.find((f) => f.id === join.fighter) ?? free[randomInt(free.length)];
    const skin = id === join.fighter ? join.skin : (this.botSkins.get(id) ?? 0);
    const token = randomBytes(18).toString('base64url');
    const name = member?.name || join.name || `Guest ${randomInt(100, 1000)}`;
    const place: Place = {
      id,
      token,
      member: member?.id ?? null,
      name,
      skin,
      client,
      queue: [],
      ack: 0,
      credit: ROOM.mostCredit,
      silent: 0,
      gone: 0,
      played: 0,
    };
    this.places.set(id, place);
    // the friend is here, so the real match begins
    if (this.bots === 'none' && this.places.size === 2) {
      this.newMatch();
      return id;
    }
    // the bot leaves, and the new player starts fresh
    const fighter = this.match.fighter(id)!;
    Object.assign(fighter, { name, isBot: false, score: 0, falls: 0 });
    if (!this.match.over || fighter.away) this.match.comeBack(fighter);
    this.tellRoster();
    this.welcome(place);
    return id;
  }

  has(token: string, member: string | null = null): boolean {
    return [...this.places.values()].some(
      (p) => (token !== '' && p.token === token) || (member !== null && p.member === member),
    );
  }

  /** The connection is gone, but the place waits for a while */
  lost(id: FighterId, client: Client): void {
    const place = this.places.get(id);
    if (place?.client === client) Object.assign(place, { client: null, queue: [], silent: ROOM.botAfter });
  }

  /** This player does not come back, so the place is free at once */
  left(id: FighterId, client: Client): void {
    this.lost(id, client);
    const place = this.places.get(id);
    if (place && !place.client) place.gone = ROOM.keepPlace;
  }

  controls(id: FighterId, message: Controls): void {
    const place = this.places.get(id);
    if (!place) return;
    message.list.forEach((input, i) => {
      const number = message.first + i;
      const newest = place.queue.at(-1)?.number ?? place.ack;
      if (number > newest) place.queue.push({ number, input });
    });
    if (place.queue.length > ROOM.longestQueue) place.queue.splice(0, place.queue.length - ROOM.longestQueue);
  }

  /** Runs 60 times each second */
  update(): void {
    this.cleanUp();
    if (this.wait > 0) {
      this.wait = Math.max(0, this.wait - TICK);
      return;
    }
    if (this.match.over && (this.nextMatch -= TICK) <= 0) return this.newMatch();

    const inputs: Record<string, Input[]> = {};
    for (const place of this.places.values()) {
      const list = this.takeControls(place);
      if (list) inputs[place.id] = list;
    }
    this.tick++;
    for (const event of this.match.step(inputs)) {
      if (event.type === 'over') {
        this.nextMatch = ROOM.results;
        void this.reportResult();
      }
      this.events.push([this.tick, packEvent(event)]);
    }
    if (this.waiting && !this.match.over) this.match.timeLeft = RULES.matchTime;
    if (this.tick % SNAPSHOT_EVERY === 0) this.sendSnapshot();
  }

  private placeOf(token: string): Place | undefined {
    return token ? [...this.places.values()].find((p) => p.token === token) : undefined;
  }

  private get skill() {
    return this.bots === 'none' ? 'normal' : this.bots;
  }

  private newMatch(): void {
    this.match = new Match({
      seed: randomInt(2 ** 32),
      arena: pickArena(this.arena, this.match?.arena.id),
      players: FIGHTERS.map(({ id, name }) => {
        const place = this.places.get(id);
        if (place) return { id, name: place.name, isBot: false, skill: this.skill };
        return this.bots === 'none'
          ? { id, name, isBot: false, away: true }
          : { id, name, isBot: true, skill: this.bots };
      }),
    });
    for (const { id, skins } of FIGHTERS) this.botSkins.set(id, randomInt(skins.length));
    this.wait = ROOM.countdown;
    this.tick = 0;
    this.events = [];
    for (const place of this.places.values()) {
      // a browser can start a moment before us, and those controls must not wait in the queue
      Object.assign(place, { queue: [], credit: ROOM.mostCredit, played: 0 });
      this.welcome(place);
    }
  }

  /** Only quick matches count. In a private room, friends could simply let each other win. */
  private async reportResult(): Promise<void> {
    if (!this.open || !this.report) return;
    const members = [...this.places.values()].filter((p) => p.member);
    // a bot that played most of the match must not collect points for somebody
    const counted = members.filter((p) => p.played >= this.tick / 2);
    for (const place of members) if (!counted.includes(place)) tell(place.client, { t: 'points', missing: 'short' });
    if (counted.length === 0) return;
    const order = this.match.standings();
    const changes = await this.report({
      id: randomUUID(),
      people: this.places.size,
      players: counted.map(({ id, member }) => {
        const place = order.findIndex((f) => f.id === id) + 1;
        return { id: member!, fighter: id, place, knockouts: order[place - 1].score, falls: order[place - 1].falls };
      }),
    });
    for (const { client, member } of counted) {
      const news = changes?.[member!];
      tell(client, news ? { t: 'points', ...news } : { t: 'points', missing: 'lost' });
    }
  }

  private cleanUp(): void {
    for (const place of this.places.values()) {
      if (place.client || ++place.gone < ROOM.keepPlace) continue;
      this.places.delete(place.id);
      const { name } = FIGHTERS.find((f) => f.id === place.id)!;
      const fighter = this.match.fighter(place.id)!;
      Object.assign(fighter, { name, isBot: this.bots !== 'none' });
      if (this.bots === 'none') this.match.leave(fighter);
      // the last person goes back to waiting for a friend
      if (this.waiting && !this.empty && !this.match.over) this.newMatch();
      this.tellRoster();
    }
  }

  /** The controls to use in this tick: none, one, or a few that came late. Undefined lets the fighter stand still. */
  private takeControls(place: Place): Input[] | undefined {
    const fighter = this.match.fighter(place.id)!;
    if (place.queue.length > 0) place.silent = 0;
    else place.silent++;
    const idle = place.silent >= ROOM.botAfter;
    if (this.bots !== 'none') fighter.isBot = idle;
    else if (idle !== fighter.away) {
      // without bots, somebody who is not here must not be an easy target
      if (idle) this.match.leave(fighter);
      else this.match.comeBack(fighter);
      this.tellRoster();
    }
    if (idle) return undefined;
    place.played++;

    place.credit = Math.min(ROOM.mostCredit, place.credit + CREDIT);
    if (fighter.respawn > 0) {
      place.ack = place.queue.at(-1)?.number ?? place.ack;
      place.queue = [];
      return undefined;
    }
    const used = place.queue.splice(0, Math.floor(place.credit));
    if (used.length > 0) {
      place.credit -= used.length;
      place.ack = used.at(-1)!.number;
    } else if (place.silent > ROOM.mostCredit) {
      // waiting longer would let a player hang in the air
      place.credit = 0;
      return undefined;
    }
    return used.map((q) => q.input);
  }

  private world(): World {
    const { fighters, rockets, drops, hearts, barrels, timeLeft, safeRadius } = this.match;
    const height = (y: number) => Math.round(y * 100) / 100;
    return {
      tick: this.tick,
      time: Math.round(timeLeft * 100) / 100,
      radius: safeRadius,
      fighters: fighters.map(packFighter),
      rockets: rockets.map((r) => packRocket(r, fighters)),
      drops: drops.map(packDrop),
      hearts: hearts.map((h) => [h.respawn > 0 ? 1 : 0, height(h.pos.y)]),
      barrels: barrels.map((b) => [b.respawn > 0 ? 1 : 0, height(b.pos.y), b.fuse > 0 ? 1 : 0]),
    };
  }

  private sendSnapshot(): void {
    // everybody gets the same world, so it is written only once
    const shared = JSON.stringify({ ...this.world(), events: this.events }).slice(1);
    this.events = [];
    for (const { id, client, ack } of this.places.values()) {
      if (!client) continue;
      const me = JSON.stringify(ownState(this.match.fighter(id)!));
      client.send(`{"t":"snap","ack":${ack},"me":${me},${shared}`);
    }
  }

  private roster() {
    return FIGHTERS.map(({ id, name }) => {
      const place = this.places.get(id);
      const away = this.match.fighter(id)!.away;
      if (place) return { id, name: place.name, skin: place.skin, bot: false, away };
      return { id, name, skin: this.botSkins.get(id) ?? 0, bot: !away, away };
    });
  }

  private tellRoster(): void {
    this.tellAll({ t: 'roster', roster: this.roster() });
  }

  private tellAll(message: ServerMessage): void {
    const text = JSON.stringify(message);
    for (const { client } of this.places.values()) client?.send(text);
  }

  private welcome(place: Place): void {
    const message: ServerMessage = {
      t: 'welcome',
      you: place.id,
      token: place.token,
      code: this.code,
      open: this.open,
      arena: this.match.arena.id,
      bots: this.bots !== 'none',
      wait: this.wait,
      over: this.match.over,
      blocks: packBlocks(this.match.arena.blocks),
      roster: this.roster(),
      world: this.world(),
      me: ownState(this.match.fighter(place.id)!),
    };
    place.client?.send(JSON.stringify(message));
  }
}
