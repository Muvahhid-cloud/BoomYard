'use client';
import { FIGHTERS, safeChoice, type FighterId } from '@boomyard/core';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties } from 'react';
import { FighterPreview } from '@/components/fighter-preview';
import { Pixel } from '@/components/pixel';
import { turnBack, turnSideways } from '@/lib/sideways';

type Choice = { fighter: FighterId; skin: number };
const BOTS = ['easy', 'normal', 'hard'] as const,
  SAVED = 'boomyard-choice';
const color = (c: string) => ({ '--c': c }) as CSSProperties;

/** Everything before a match: who you are, and who you play against. */
export function Lobby({ asked }: { asked: Choice | null }) {
  const [choice, setChoice] = useState<Choice>(asked ?? { fighter: 'finn', skin: 0 }),
    [bots, setBots] = useState<(typeof BOTS)[number]>('normal');
  const fighter = FIGHTERS.find((f) => f.id === choice.fighter)!;

  // Remember the last choice on this device. A link from the home page wins over it.
  useEffect(turnBack, []);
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
        <Link
          className="button"
          onClick={() => void turnSideways()}
          href={`/match?fighter=${fighter.id}&skin=${choice.skin}&bots=${bots}`}
        >
          Start match
        </Link>
      </section>

      <section className="match online">
        <h2>Fight people</h2>
        <p>Quick matches and private rooms with a four-letter code are being built. Train on the bots until then.</p>
      </section>
    </div>
  );
}
