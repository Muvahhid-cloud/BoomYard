'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FighterView } from '@/game/fighter-view';
import { Game, type GameOptions, type GameState, type Result } from '@/game/game';
import { PICTURE_MODES, savedMode, type PictureMode } from '@/game/picture';
import { turnSideways } from '@/lib/sideways';
import './match.css';

declare global {
  interface Window {
    boomyard?: Game;
  }
}

/** The whole match page. React draws the menus. The numbers on top of the game are changed by game/hud.ts. */
export function MatchScreen({ fighter, skin, bots }: GameOptions) {
  const root = useRef<HTMLElement>(null),
    game = useRef<Game | null>(null);
  const [state, setState] = useState<GameState>('playing'),
    [results, setResults] = useState<Result[]>([]);
  const [soundOn, setSoundOn] = useState(true),
    [mouseSpeed, setMouseSpeed] = useState(1),
    [broken, setBroken] = useState(false);

  useEffect(() => {
    FighterView.font = getComputedStyle(document.documentElement).getPropertyValue('--font-title') || 'monospace';
    try {
      game.current = new Game(
        root.current!,
        { fighter, skin, bots },
        {
          state: (next, list) => {
            setState(next);
            setResults(list);
          },
          sound: setSoundOn,
          ready: () => setReady(true),
        },
      );
      window.boomyard = game.current; // for our tests, and for curious people
    } catch (error) {
      console.error(error);
      setBroken(true);
    }
    return () => {
      game.current?.dispose();
      game.current = null;
      delete window.boomyard;
    };
  }, [fighter, skin, bots]);

  const [picture, setPicture] = useState<PictureMode>(savedMode);
  const nextPicture = () => {
    const next = PICTURE_MODES[(PICTURE_MODES.indexOf(picture) + 1) % PICTURE_MODES.length];
    setPicture(next);
    game.current?.picture.setMode(next);
  };

  const [ready, setReady] = useState(false);
  const lobby = `/play?fighter=${fighter}&skin=${skin}`,
    winner = results[0];
  if (broken)
    return (
      <main className="loading">
        <h1>No 3D here</h1>
        <p>This browser cannot draw the game. Try a newer one, or turn on hardware acceleration.</p>
        <Link className="button" href={lobby}>
          Back
        </Link>
      </main>
    );

  return (
    <main ref={root} className="arena" data-state={state}>
      <h1 className="hidden">Boomyard match</h1>
      {!ready && (
        <div className="loading cover" role="status">
          <strong>Building the yard</strong>
        </div>
      )}
      <canvas aria-label="The match, seen from behind your fighter" />
      <div className="hud">
        <div data-hud="hurt" className="hurt" />
        <div data-hud="labels" />
        <div data-hud="aim" className="aim">
          <i />
          <i />
          <i />
          <i />
          <b data-hud="reload" />
        </div>
        <div data-hud="attacker" className="attacker" />
        <div data-hud="scores" className="scores" />
        <div data-hud="clock" className="clock plate" />
        <div data-hud="feed" className="feed" />
        <div data-hud="message" className="message" aria-live="polite">
          <span data-hud="message-big" />
          <small data-hud="message-small" />
        </div>
        <div data-hud="back" className="back" />
        <div className="health">
          <strong data-hud="health-number" />
          <div className="bar">
            <i data-hud="health-slow" />
            <i data-hud="health" />
          </div>
          <div className="bar small">
            <i data-hud="dash" />
          </div>
        </div>
        <div className="gun">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img data-hud="gun-picture" src="/media/boomer.png" alt="" width={84} height={52} />
          <strong data-hud="gun" />
          <span data-hud="ammo" />
        </div>
        <div data-hud="pad" className="pad">
          <div className="stick">
            <div data-hud="nub" />
          </div>
          <b data-key="pause" role="button" aria-label="Pause" />
          <b data-key="fire">Fire</b>
          <b data-key="Space">Jump</b>
          <b data-key="dash">Dash</b>
        </div>
      </div>

      <section className="turn" aria-label="Turn your phone">
        <div className="phone" aria-hidden />
        <h2>Turn your phone</h2>
        <p>The match waits for you.</p>
        <div className="row">
          {document.fullscreenEnabled && (
            <button className="button" onClick={() => void turnSideways()}>
              Turn it for me
            </button>
          )}
          <Link className="button light" href={lobby}>
            Leave
          </Link>
        </div>
      </section>

      {state === 'paused' && (
        <section className="menu paused" aria-label="Paused">
          <h2>Paused</h2>
          <label>
            Aim speed{' '}
            <input
              type="range"
              min="0.3"
              max="2.5"
              step="0.1"
              value={mouseSpeed}
              onChange={(e) => {
                const speed = Number(e.target.value);
                setMouseSpeed(speed);
                if (game.current) game.current.controls.mouseSpeed = speed;
              }}
            />
          </label>
          <div className="row">
            <button className="button" autoFocus onClick={() => game.current?.resume()}>
              Keep going
            </button>
            <button className="button light" onClick={nextPicture}>
              Picture: {picture}
            </button>
            <button className="button light" onClick={() => game.current?.toggleSound()}>
              {soundOn ? 'Sound: on' : 'Sound: off'}
            </button>
            <Link className="button light" href={lobby}>
              Leave
            </Link>
          </div>
        </section>
      )}

      {state === 'over' && winner && (
        <section className="menu over" aria-label="Results">
          <h2>{winner.isMe ? 'You win' : `${winner.name} wins`}</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Fighter</th>
                <th scope="col">Knockouts</th>
                <th scope="col">Falls</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={r.id} className={r.isMe ? 'me' : ''}>
                  <td>{i + 1}</td>
                  <th scope="row" style={{ color: r.color }}>
                    {r.name}
                  </th>
                  <td>{r.score}</td>
                  <td>{r.falls}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <button className="button" autoFocus onClick={() => game.current?.restart()}>
              Play again
            </button>
            <Link className="button light" href={lobby}>
              Leave
            </Link>
          </div>
        </section>
      )}
    </main>
  );
}
