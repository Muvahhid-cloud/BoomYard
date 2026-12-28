// Notes that the website and the game server send to each other. Everybody can read them, but nobody can change them:
// both sides know a secret, and a signature made with it fits only one exact text. For Node.js only, not for browsers.
import { createHmac, timingSafeEqual } from 'node:crypto';

/** ticket: who a player is, from the website. result: how a match ended, from the game server. */
export type NoteKind = 'ticket' | 'result';
export type Ticket = { id: string; name: string };
/** Only signed-in players are in the list, in the order of their places */
export type MatchResult = {
  id: string;
  /** Everyone who fought and is not a bot */ people: number;
  players: { id: string; fighter: string; place: number; knockouts: number; falls: number }[];
};
export type PointsChange = { change: number; points: number };

export const SHORTEST_SECRET = 32;

// the kind is part of the signature, so a ticket can never be used as a result
const signature = (kind: NoteKind, body: string, secret: string) =>
  createHmac('sha256', secret).update(`${kind}.${body}`).digest();

export function signNote(kind: NoteKind, data: Ticket | MatchResult, secret: string, seconds: number): string {
  const text = JSON.stringify({ data, until: Date.now() + seconds * 1000 });
  const body = Buffer.from(text).toString('base64url');
  return `${body}.${signature(kind, body, secret).toString('base64url')}`;
}

/** What is inside, or null when the note is false, changed or too old */
export function readNote(kind: 'ticket', note: string, secret: string): Ticket | null;
export function readNote(kind: 'result', note: string, secret: string): MatchResult | null;
export function readNote(kind: NoteKind, note: string, secret: string): unknown {
  const [body, given, more] = note.split('.');
  if (!body || !given || more !== undefined || secret.length < SHORTEST_SECRET) return null;
  const right = signature(kind, body, secret);
  const signed = Buffer.from(given, 'base64url');
  if (signed.length !== right.length || !timingSafeEqual(signed, right)) return null;
  const { data, until } = JSON.parse(Buffer.from(body, 'base64url').toString());
  return until > Date.now() ? data : null;
}
