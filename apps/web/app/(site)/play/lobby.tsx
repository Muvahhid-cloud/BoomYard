'use client';
import {
  cleanCode,
  FIGHTERS,
  NAME_LENGTH,
  safeChoice,
  type ArenaChoice,
  type FighterId,
  type RoomBots,
} from '@boomyard/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { ArenaPicker } from '@/components/arena-picker';
import { FighterPreview } from '@/components/fighter-preview';
import { Pixel } from '@/components/pixel';
import { saveArena, savedArena } from '@/lib/arena-choice';
import { accountName } from '@/lib/account-name';
import { saveName, savedName } from '@/lib/name';
import { wakeServer } from '@/lib/server';
import { turnBack, turnSideways } from '@/lib/sideways';

type Choice = { fighter: FighterId; skin: number };
const BOTS = ['easy', 'normal', 'hard'] as const,
  SAVED = 'boomyard-choice';
const ROOM_BOTS = ['none', ...BOTS] as const;
const big = (word: string) => word[0].toUpperCase() + word.slice(1);
const color = (c: string) => ({ '--c': c }) as CSSProperties;

type LobbyOptions = {
  asked: Choice | null;
  server: string | null;
  /** The code from a friend's link */ invited?: string;
  /** Only the private room, instead of bots and quick matches */ friends?: boolean;
};
/** Everything before a match: who you are, where you fight, and who you play against. */
export function Lobby({ asked, server, invited = '', friends = false }: LobbyOptions) {
  const [choice, setChoice] = useState<Choice>(asked ?? { fighter: 'finn', skin: 0 }),
    [bots, setBots] = useState<(typeof BOTS)[number]>('normal');
  const [arena, setArena] = useState<ArenaChoice>('random'),
    [roomBots, setRoomBots] = useState<RoomBots>('normal');
  const [account, setAccount] = useState('');
  const [name, setName] = useState(''),
    [code, setCode] = useState(invited),
    [wrongCode, setWrongCode] = useState(false);
  const router = useRouter();
  useEffect(() => {
    setArena(savedArena());
    setName(savedName());
    setAccount(accountName());
  }, []);
  const fighter = FIGHTERS.find((f) => f.id === choice.fighter)!;

  // Remember the last choice on this device. A link from the home page wins over it.
  useEffect(turnBack, []);
  useEffect(() => wakeServer(server), [server]);
  useEffect(() => {
    if (asked) return;
    try {
      const old = JSON.parse(localStorage.getItem(SAVED) ?? 'null');
      if (old) setChoice(safeChoice(old.fighter, old.skin));
    } catch {
      /* storage can be off or broken: keep the default */
    }
  }, [asked]);
  const choose = (next: Choice) => {
    setChoice(next);
    try {
      localStorage.setItem(SAVED, JSON.stringify(next));
    } catch {
      /* not important */
    }
  };

  const place = arena === 'random' ? '' : `&arena=${arena}`;
  const me = `fighter=${fighter.id}&skin=${choice.skin}`;
  const joinRoom = (event: FormEvent) => {
    event.preventDefault();
    const clean = cleanCode(code);
    setWrongCode(!clean);
    if (!clean) return;
    void turnSideways();
    router.push(`/match?room=${clean}&${me}`);
  };

  const you = (
    <section className="you" style={color(fighter.color)} aria-label="Your fighter">
      <FighterPreview fighter={fighter.id} skin={choice.skin} />
      <p>
        <strong>{fighter.name}</strong> {fighter.skins[choice.skin]}
      </p>
    </section>
  );
  const Title = friends ? 'h2' : 'h1';
  const picks = (
    <div className="picks">
      <Title>Choose your fighter</Title>
      <fieldset className="cards five">
        <legend>Fighter</legend>
        {FIGHTERS.map((f) => (
          <label key={f.id} style={color(f.color)}>
            <input
              type="radio"
              name="fighter"
              checked={f.id === fighter.id}
              onChange={() => choose({ fighter: f.id, skin: 0 })}
            />
            <Pixel name={`${f.id}-0`} />
            <span>{f.name}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="cards four">
        <legend>Skin</legend>
        {fighter.skins.map((skin, i) => (
          <label key={skin} style={color(fighter.color)}>
            <input
              type="radio"
              name="skin"
              checked={i === choice.skin}
              onChange={() => choose({ fighter: fighter.id, skin: i })}
            />
            <Pixel name={`${fighter.id}-${i}`} />
            <span>{skin}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
  const arenas = (
    <ArenaPicker
      arena={arena}
      choose={(next) => {
        setArena(next);
        saveArena(next);
      }}
    />
  );
  const nameField = (
    <label className="field">
      Your name
      <input
        value={name}
        maxLength={NAME_LENGTH}
        placeholder="Guest"
        autoComplete="nickname"
        onChange={(e) => {
          setName(e.target.value);
          saveName(e.target.value);
        }}
      />
    </label>
  );

  if (friends)
    return (
      <div className="lobby">
        {you}
        <div className="room-side">
          <h1>{invited ? `You are invited to room ${invited}` : 'Private match'}</h1>
          {account ? <p>You fight as {account}.</p> : nameField}
          {!invited && (
            <section className="match" aria-labelledby="make-room">
              <h2 id="make-room">Make a room</h2>
              <fieldset className="levels">
                <legend>Bots in the empty places</legend>
                {ROOM_BOTS.map((b) => (
                  <label key={b}>
                    <input type="radio" name="room-bots" checked={b === roomBots} onChange={() => setRoomBots(b)} />
                    <span>{b === 'none' ? 'No bots' : big(b)}</span>
                  </label>
                ))}
              </fieldset>
              <p>
                {roomBots === 'none'
                  ? 'Only you and your friends. The match starts when the first friend joins.'
                  : 'Bots leave when your friends join.'}
              </p>
              <Link
                className="button"
                onClick={() => void turnSideways()}
                href={`/match?online=create&${me}&bots=${roomBots}${place}`}
              >
                Make a private room
              </Link>
            </section>
          )}
          <section className="match" aria-labelledby="join-room">
            <h2 id="join-room">{invited ? 'Join your friend' : 'Join a friend'}</h2>
            <form className="code" onSubmit={joinRoom}>
              <label className="field">
                Room code
                <input
                  value={code}
                  maxLength={4}
                  placeholder="BCDF"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-invalid={wrongCode}
                  aria-describedby="code-help"
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    setWrongCode(false);
                  }}
                />
              </label>
              <button className={`button ${invited ? '' : 'light'}`}>Join room</button>
            </form>
            <p id="code-help" role="status">
              {wrongCode
                ? 'A room code has four letters, without A, E, I, O, U and Y.'
                : 'Your friend sees the code on the left side of the match.'}
            </p>
          </section>
        </div>
        {/* the friend who made the room has already chosen its arena */}
        {!invited && arenas}
        {picks}
      </div>
    );

  return (
    <div className="lobby">
      {you}
      {picks}
      {arenas}
      <div className="modes">
        <section className="match">
          <h2>Fight the bots</h2>
          <fieldset className="levels">
            <legend>How good are they?</legend>
            {BOTS.map((b) => (
              <label key={b}>
                <input type="radio" name="bots" checked={b === bots} onChange={() => setBots(b)} />
                <span>{big(b)}</span>
              </label>
            ))}
          </fieldset>
          <Link className="button" onClick={() => void turnSideways()} href={`/match?${me}&bots=${bots}${place}`}>
            Start match
          </Link>
        </section>
        <section className="match online">
          <h2>Fight people</h2>
          {account ? (
            <p>You fight as {account}. Quick matches bring points.</p>
          ) : (
            <>
              {nameField}
              <p>
                Guests get no points. <Link href="/login">Log in</Link> to be in the ranking.
              </p>
            </>
          )}
          <p>Quick matches use a random arena.</p>
          <Link className="button" onClick={() => void turnSideways()} href={`/match?online=quick&${me}`}>
            Quick match
          </Link>
        </section>
      </div>
    </div>
  );
}
