'use client';
import { cleanCode, FIGHTERS, NAME_LENGTH, safeChoice, type FighterId } from '@boomyard/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { FighterPreview } from '@/components/fighter-preview';
import { Pixel } from '@/components/pixel';
import { accountName } from '@/lib/account-name';
import { saveName, savedName } from '@/lib/name';
import { wakeServer } from '@/lib/server';
import { turnBack, turnSideways } from '@/lib/sideways';

type Choice = { fighter: FighterId; skin: number };
const BOTS = ['easy', 'normal', 'hard'] as const,
  SAVED = 'boomyard-choice';
const color = (c: string) => ({ '--c': c }) as CSSProperties;

/** Everything before a match: who you are, and who you play against. */
export function Lobby({ asked, invited, server }: { asked: Choice | null; invited: string; server: string | null }) {
  const [choice, setChoice] = useState<Choice>(asked ?? { fighter: 'finn', skin: 0 }),
    [bots, setBots] = useState<(typeof BOTS)[number]>('normal');
  const [account, setAccount] = useState('');
  const [name, setName] = useState(''),
    [code, setCode] = useState(invited),
    [wrongCode, setWrongCode] = useState(false);
  const router = useRouter();
  useEffect(() => {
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

  const me = `fighter=${fighter.id}&skin=${choice.skin}`;
  const joinRoom = (event: FormEvent) => {
    event.preventDefault();
    const clean = cleanCode(code);
    setWrongCode(!clean);
    if (!clean) return;
    void turnSideways();
    router.push(`/match?room=${clean}&${me}`);
  };

  return (
    <div className="lobby">
      <section className="you" style={color(fighter.color)} aria-label="Your fighter">
        <FighterPreview fighter={fighter.id} skin={choice.skin} />
        <p>
          <strong>{fighter.name}</strong> {fighter.skins[choice.skin]}
        </p>
      </section>

      <div className="picks">
        <h1>Choose your fighter</h1>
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

      <section className="match">
        <h2>Fight the bots</h2>
        <fieldset className="levels">
          <legend>How good are they?</legend>
          {BOTS.map((b) => (
            <label key={b}>
              <input type="radio" name="bots" checked={b === bots} onChange={() => setBots(b)} />
              <span>{b[0].toUpperCase() + b.slice(1)}</span>
            </label>
          ))}
        </fieldset>
        <Link className="button" onClick={() => void turnSideways()} href={`/match?${me}&bots=${bots}`}>
          Start match
        </Link>
      </section>

      <section className="match online">
        <h2>{invited ? `You are invited to room ${invited}` : 'Fight people'}</h2>
        {account ? (
          <p>You fight as {account}. Quick matches bring points.</p>
        ) : (
          <>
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
            <p>
              Guests get no points. <Link href="/login">Log in</Link> to be in the ranking.
            </p>
          </>
        )}
        <div className="row">
          <Link className="button" onClick={() => void turnSideways()} href={`/match?online=quick&${me}`}>
            Quick match
          </Link>
          <Link className="button light" onClick={() => void turnSideways()} href={`/match?online=create&${me}`}>
            Make a private room
          </Link>
        </div>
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
          {wrongCode ? 'A room code has four letters, without A, E, I, O, U and Y.' : 'Bots fight in the empty places.'}
        </p>
      </section>
    </div>
  );
}
