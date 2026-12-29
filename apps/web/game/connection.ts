// Talks to the game server: joins a match, comes back after a lost connection, and hands over every update.
import {
  OnlineMatch,
  PROTOCOL,
  type Join,
  type PointsNews,
  type Problem,
  type Seat,
  type ServerMessage,
  type Welcome,
} from '@boomyard/core';

export type JoinChoice = Pick<Join, 'mode' | 'code' | 'name' | 'fighter' | 'skin' | 'bots' | 'arena'>;
export type Trouble = Problem | 'no-server';
export type ConnectionCallbacks = {
  /** A match to play, also after every restart and every lost connection */
  match(match: OnlineMatch, welcome: Welcome): void;
  roster(roster: Seat[]): void;
  /** The server takes long to answer. A free server sleeps when nobody plays. */ slow(): void;
  /** False while the connection is lost and we try again */ linked(linked: boolean): void;
  trouble(trouble: Trouble): void;
  /** After a quick match, for signed-in players */ points(news: PointsNews): void;
};

const PLACE = 'boomyard-place'; // this tab's place in a room
const LEFT = 4001; // tells the server that we do not come back
const SILENCE = 7000; // milliseconds without any message, longer than the countdown
const SLOW = 4000;
const GIVE_UP_FIRST = 120000; // a sleeping server needs about a minute to wake up
const CONNECTING = 30000; // one try
const GIVE_UP_LATER = 60000; // the server keeps our place for this long

export class Connection {
  match: OnlineMatch | null = null;
  /** When the countdown ends, on the browser's clock */ startsAt = 0;
  private socket: WebSocket | null = null;
  private heard = 0;
  private lostAt: number | null = performance.now();
  private tries = 0;
  private retry = 0;
  private watch: number;
  private slowTimer: number;
  private began = 0;
  private ended = false;

  constructor(
    private url: string,
    private choice: JoinChoice,
    private tell: ConnectionCallbacks,
    /** Asks the website who we are. Empty for guests. */ private getTicket: () => Promise<string>,
  ) {
    this.watch = window.setInterval(() => {
      const now = performance.now();
      const state = this.socket?.readyState;
      if (state === WebSocket.OPEN && now - this.heard > SILENCE) this.socket!.close();
      if (state === WebSocket.CONNECTING && now - this.began > CONNECTING) this.socket!.close();
    }, 1000);
    this.slowTimer = window.setTimeout(() => !this.match && this.tell.slow(), SLOW);
    this.connect();
  }

  /** Gives the place in the room back */
  leave() {
    if (!this.ended) sessionStorage.removeItem(PLACE);
    this.end();
  }

  private end() {
    this.ended = true;
    clearInterval(this.watch);
    clearTimeout(this.retry);
    clearTimeout(this.slowTimer);
    const { socket } = this;
    if (!socket) return;
    socket.onmessage = socket.onclose = null;
    if (socket.readyState === WebSocket.CONNECTING) socket.onopen = () => socket.close(LEFT);
    else socket.close(LEFT);
  }

  private connect() {
    // asked every time, because a ticket is only good for two minutes
    const ticket = this.getTicket().catch(() => '');
    const socket = (this.socket = new WebSocket(this.url));
    this.began = performance.now();
    socket.onopen = async () => {
      this.heard = performance.now();
      const mine = await ticket;
      if (socket.readyState !== WebSocket.OPEN) return;
      const token = sessionStorage.getItem(PLACE) ?? '';
      const join: Join = { t: 'join', v: PROTOCOL, ...this.choice, token, ticket: mine };
      socket.send(JSON.stringify(join));
    };
    socket.onmessage = ({ data }) => this.read(JSON.parse(data) as ServerMessage, socket);
    socket.onclose = () => this.lost();
  }

  private read(message: ServerMessage, socket: WebSocket) {
    this.heard = performance.now();
    if (message.t === 'snap') this.match?.receive(message);
    if (message.t === 'roster') {
      this.match?.setRoster(message.roster);
      this.tell.roster(message.roster);
    }
    if (message.t === 'points') this.tell.points(message);
    if (message.t === 'problem') {
      this.end();
      this.tell.trouble(message.problem);
    }
    if (message.t !== 'welcome') return;
    sessionStorage.setItem(PLACE, message.token);
    // from now on we want exactly this room, also when we have to connect again
    if (this.choice.mode === 'create') this.choice = { ...this.choice, mode: 'join', code: message.code };
    this.startsAt = this.heard + message.wait * 1000;
    const send = (text: string) => socket.readyState === WebSocket.OPEN && socket.send(text);
    this.match = new OnlineMatch(message, send, this.match?.sequence);
    if (this.lostAt !== null) this.tell.linked(true);
    this.lostAt = null;
    this.tries = 0;
    this.tell.match(this.match, message);
  }

  private lost() {
    const now = performance.now();
    if (this.lostAt === null) {
      this.lostAt = now;
      this.tell.linked(false);
    }
    if (now - this.lostAt > (this.match ? GIVE_UP_LATER : GIVE_UP_FIRST)) {
      this.end();
      this.tell.trouble('no-server');
      return;
    }
    this.retry = window.setTimeout(() => this.connect(), Math.min(4000, 400 * 2 ** this.tries++));
  }
}
