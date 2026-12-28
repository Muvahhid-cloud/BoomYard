// Notes that the website and the game server send to each other. Everybody can read them, but nobody can change them.
// Each side signs with its own private key and shows everybody its public key, which can only check signatures.
// So there is no shared secret that somebody has to copy, or could steal. For Node.js only, not for browsers.
import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify } from 'node:crypto';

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

export const newSecret = () => randomBytes(32).toString('base64url');

// Ed25519 makes a key pair out of any 32 bytes. This is the standard text in front of them.
const PRIVATE_KEY = Buffer.from('302e020100300506032b657004220420', 'hex');
const privateKey = (secret: string) => {
  const key = Buffer.concat([PRIVATE_KEY, createHash('sha256').update(secret).digest()]);
  return createPrivateKey({ key, format: 'der', type: 'pkcs8' });
};
export const publicKey = (secret: string): string => createPublicKey(privateKey(secret)).export({ format: 'jwk' }).x!;

// the kind is part of the signed text, so a ticket can never be used as a result
const signedText = (kind: NoteKind, body: string) => Buffer.from(`${kind}.${body}`);

export function signNote(kind: NoteKind, data: Ticket | MatchResult, secret: string, seconds: number): string {
  const text = JSON.stringify({ data, until: Date.now() + seconds * 1000 });
  const body = Buffer.from(text).toString('base64url');
  return `${body}.${sign(null, signedText(kind, body), privateKey(secret)).toString('base64url')}`;
}

type Notes = { ticket: Ticket; result: MatchResult };
/** What is inside, or null when the note is false, changed or too old */
export function readNote<K extends NoteKind>(kind: K, note: string, key: string): Notes[K] | null {
  const [body, signature, more] = note.split('.');
  if (!body || !signature || more !== undefined) return null;
  const signer = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key }, format: 'jwk' });
  if (!verify(null, signedText(kind, body), signer, Buffer.from(signature, 'base64url'))) return null;
  const { data, until } = JSON.parse(Buffer.from(body, 'base64url').toString());
  return until > Date.now() ? data : null;
}

const KEY_AGE = 10 * 60 * 1000;
const ASK_AGAIN = 2000;

/** Reads notes from the other side. It asks there for the public key, and asks again when a signature does not fit. */
export class Signer {
  private url: URL;
  private key = '';
  private asked = -Infinity;
  private asking: Promise<void> | null = null;

  constructor(url: URL) {
    this.url = url;
  }

  async read<K extends NoteKind>(kind: K, note: string): Promise<Notes[K] | null> {
    if (!note) return null;
    if (!this.key || Date.now() - this.asked > KEY_AGE) await this.ask();
    const first = this.key && readNote(kind, note, this.key);
    if (first) return first;
    const old = this.key;
    await this.ask();
    return this.key && this.key !== old ? readNote(kind, note, this.key) : null;
  }

  /** Many false notes must not make us ask all the time */
  ask(): Promise<void> {
    if (this.asking) return this.asking;
    if (Date.now() - this.asked < ASK_AGAIN) return Promise.resolve();
    this.asked = Date.now();
    this.asking = fetch(this.url, { signal: AbortSignal.timeout(6000), cache: 'no-store' })
      .then(async (response) => {
        const { key } = (await response.json()) as { key?: unknown };
        if (typeof key === 'string' && /^[\w-]{43}$/.test(key)) this.key = key;
      })
      .catch((error: Error) => console.error(`No key from ${this.url.host}: ${error.message}`))
      .finally(() => (this.asking = null));
    return this.asking;
  }
}
