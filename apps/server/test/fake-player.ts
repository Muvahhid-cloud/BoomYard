// A player without a screen: it joins, presses keys, and remembers everything that happens.
import {
  NO_INPUT,
  OnlineMatch,
  PROTOCOL,
  TICK,
  type GameEvent,
  type Input,
  type Join,
  type PointsNews,
  type ServerMessage,
  type Welcome,
} from '@boomyard/core';

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export async function until(what: string, done: () => unknown, ms = 5000): Promise<void> {
  for (const end = performance.now() + ms; !done(); await wait(5))
    if (performance.now() > end) throw new Error(`waited too long for: ${what}`);
}

export class FakePlayer {
  match: OnlineMatch | null = null;
  welcome: Welcome | null = null;
  problem = '';
  closed = false;
  welcomes = 0;
  bytes = 0;
  points: PointsNews[] = [];
  events: GameEvent[] = [];
  corrections: number[] = [];
  hold: Partial<Input> = {};
  onTick: (() => void) | null = null;
  readonly socket: WebSocket;
  private timer: NodeJS.Timeout | undefined;

  constructor(port: number, join: Partial<Join> = {}) {
    this.socket = new WebSocket(`ws://localhost:${port}`);
    const first = {
      t: 'join',
      v: PROTOCOL,
      name: 'Test',
      fighter: 'finn',
      skin: 0,
      mode: 'quick',
      code: '',
      bots: 'normal',
      arena: 'yard', // the tests know where its walls are
      token: '',
      ticket: '',
    };
    this.socket.onopen = () => this.send(JSON.stringify({ ...first, ...join }));
    this.socket.onclose = () => (this.closed = true);
    this.socket.onmessage = ({ data }) => this.read(String(data));
  }

  /** Joins and waits until the match runs */
  static async play(port: number, join: Partial<Join> = {}): Promise<FakePlayer> {
    const player = new FakePlayer(port, join);
    await until('the welcome', () => player.match);
    return player;
  }

  send(text: string): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(text);
  }

  /** Presses the keys in `hold` 60 times a second */
  start(): this {
    let due = performance.now();
    this.timer = setInterval(() => {
      for (; due <= performance.now(); due += TICK * 1000) {
        this.onTick?.();
        const { match } = this;
        if (!match) continue;
        this.events.push(...match.step({ [match.me.id]: { ...NO_INPUT, yaw: match.me.yaw, ...this.hold } }));
      }
    }, 4);
    return this;
  }

  /** Sends nothing any more, but stays connected */
  stop(): void {
    clearInterval(this.timer);
  }

  leave(): void {
    this.stop();
    this.socket.close();
  }

  private read(text: string): void {
    this.bytes += text.length;
    const message = JSON.parse(text) as ServerMessage;
    if (message.t === 'problem') this.problem = message.problem;
    if (message.t === 'points') this.points.push(message);
    if (message.t === 'roster') this.match?.setRoster(message.roster);
    if (message.t === 'welcome') {
      this.welcome = message;
      this.welcomes++;
      this.match = new OnlineMatch(message, (out) => this.send(out), this.match?.sequence);
    }
    if (message.t === 'snap' && this.match) {
      this.match.receive(message);
      this.corrections.push(this.match.correction);
    }
  }
}
