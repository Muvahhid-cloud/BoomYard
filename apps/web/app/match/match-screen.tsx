'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Join, PointsNews, RoomBots, Seat } from '@boomyard/core';
import { Connection, type Trouble } from '@/game/connection';
import { FighterView } from '@/game/fighter-view';
import { Game, type GameCallbacks, type GameOptions, type GameState, type Result } from '@/game/game';
import { PICTURE_MODES, savedMode, type PictureMode } from '@/game/picture';
import { accountName } from '@/lib/account-name';
import { savedName } from '@/lib/name';
import { gameServer } from '@/lib/server';
import { turnSideways } from '@/lib/sideways';
import './match.css';

declare global {
  interface Window {
    boomyard?: Game;
  }
}

export type MatchOptions = GameOptions & {
  /** null is a match against bots, without a server */ mode: Join['mode'] | null;
  code: string;
  /** For a new private room */ roomBots: RoomBots;
  /** Address of the game server. null means port 3200 on the same computer as the website. */ server: string | null;
};

const TROUBLE: Record<Trouble, [title: string, text: string]> = {
  'no-server': ['No answer', 'The game server cannot be reached. Check your internet, or try again in a minute.'],
  'no-room': ['Room not found', 'Nobody is in a room with this code any more. Check the letters, or make a new room.'],
  full: ['Room is full', 'Five people are already fighting there.'],
  busy: ['Too many matches', 'All places are taken right now. Try again in a minute.'],
  'old-version': ['New version', 'The game was updated. Load the page again.'],
  'bad-message': ['Something broke', 'The server closed the connection. Load the page again.'],
  elsewhere: ['Opened twice', 'You are playing this match in another tab.'],
};
/** Asks our website for a ticket, but only when somebody is logged in */
async function getTicket(): Promise<string> {
  if (!accountName()) return '';
  const response = await fetch('/api/ticket', { signal: AbortSignal.timeout(4000) });
  return response.ok ? (await response.json()).ticket : '';
}

const AGAIN: Trouble[] = ['no-server', 'busy', 'old-version', 'bad-message'];

function pointsText(news: PointsNews | null, isPrivate: boolean, isPlayer: boolean): string {
  if (isPrivate) return 'Private rooms bring no points.';
  if (!isPlayer) return 'Log in before the next match to get points.';
  if (!news) return 'Counting your points';
  if ('change' in news) return `${news.change < 0 ? '' : '+'}${news.change} points. You have ${news.points} now.`;
  return news.missing === 'short'
    ? 'No points: play at least half of a match.'
    : 'Your points could not be saved this time.';
}

/** The whole match page. React draws the menus. The numbers on top of the game are changed by game/hud.ts. */
export function MatchScreen({ fighter, skin, bots, arena, roomBots, mode, code, server }: MatchOptions) {
  const root = useRef<HTMLElement>(null),
    game = useRef<Game | null>(null);
  const [state, setState] = useState<GameState>('playing'),
    [results, setResults] = useState<Result[]>([]);
  const [mouseSpeed, setMouseSpeed] = useState(1),
    [broken, setBroken] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null),
    [linked, setLinked] = useState(true),
    [slow, setSlow] = useState(false),
    [room, setRoom] = useState(''),
    [alone, setAlone] = useState(false),
    [copied, setCopied] = useState(false),
    [news, setNews] = useState<PointsNews | null>(null);

  useEffect(() => {
    FighterView.font = getComputedStyle(document.documentElement).getPropertyValue('--title') || 'monospace';
    const callbacks: GameCallbacks = {
      state: (next, list) => {
        setState(next);
        setResults(list);
      },
      ready: () => setReady(true),
    };
    const start = (online?: Connection) => {
      try {
        game.current = new Game(root.current!, { fighter, skin, bots, arena }, callbacks, online);
        window.boomyard = game.current; // for our tests, and for curious people
      } catch (error) {
        console.error(error);
        setBroken(true);
        online?.leave();
      }
    };
    const stop = () => {
      game.current?.dispose();
      game.current = null;
      delete window.boomyard;
    };
    if (!mode) {
      start();
      return stop;
    }

    let onlyPeople = false;
    const count = (roster: Seat[]) => setAlone(onlyPeople && roster.filter((seat) => !seat.away).length < 2);
    const connection = new Connection(
      gameServer(server),
      { mode, code, name: savedName(), fighter, skin, bots: roomBots, arena },
      {
        match: (match, welcome) => {
          setNews(null);
          onlyPeople = !welcome.bots;
          count(welcome.roster);
          if (game.current) game.current.restart();
          else start(connection);
          const taken = welcome.you !== fighter && game.current;
          if (taken) game.current!.greet(match.me.id);
          if (welcome.open) return;
          setRoom(welcome.code);
          // so a refresh comes back to the same room
          history.replaceState(null, '', `/match?room=${welcome.code}&fighter=${fighter}&skin=${skin}`);
        },
        roster: (roster) => {
          count(roster);
          game.current?.dressOnline();
        },
        slow: () => setSlow(true),
        linked: setLinked,
        points: setNews,
        trouble: (what) => {
          stop();
          setTrouble(what);
        },
      },
      getTicket,
    );
    return () => {
      connection.leave();
      stop();
    };
  }, [fighter, skin, bots, arena, roomBots, mode, code, server]);

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/private?room=${room}`);
      setCopied(true);
    } catch {
      // not allowed: the code is on the screen, so it can still be told to a friend
    }
  };

  const [picture, setPicture] = useState<PictureMode>(savedMode);
  const nextPicture = () => {
    const next = PICTURE_MODES[(PICTURE_MODES.indexOf(picture) + 1) % PICTURE_MODES.length];
    setPicture(next);
    game.current?.picture.setMode(next);
  };

  const [ready, setReady] = useState(false);
  const lobby = `/${mode === 'create' || mode === 'join' ? 'private' : 'play'}?fighter=${fighter}&skin=${skin}`,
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

  if (trouble)
    return (
      <main className="loading">
        <h1>{TROUBLE[trouble][0]}</h1>
        <p>{TROUBLE[trouble][1]}</p>
        <div className="row">
          {AGAIN.includes(trouble) && (
            <button className="button" onClick={() => location.reload()}>
              Try again
            </button>
          )}
          <Link className="button light" href={lobby}>
            Back
          </Link>
        </div>
      </main>
    );

  return (
    <main ref={root} className="arena" data-state={state}>
      <h1 className="hidden">Boomyard match</h1>
      {!ready && (
        <div className="loading cover" role="status">
          <strong>{slow ? 'Waking up the server' : mode ? 'Finding your match' : 'Building the yard'}</strong>
          {slow && (
            <>
              <p>It sleeps when nobody plays. This can take a minute, and then your match starts by itself.</p>
              <Link className="button" href={`/match?fighter=${fighter}&skin=${skin}`}>
                Fight bots now
              </Link>
            </>
          )}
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
        <div className="left">
          <div data-hud="scores" className="scores" />
          {room && <div className="room plate">Room {room}</div>}
          {room && alone && state !== 'over' && (
            <div className="alone plate" role="status">
              Waiting for a friend. The match starts when somebody joins.
            </div>
          )}
        </div>
        {!linked && ready && (
          <div className="offline plate" role="status">
            Connection lost. Trying again.
          </div>
        )}
        <div data-hud="clock" className="clock plate" />
        <div data-hud="feed" className="feed" />
        <div data-hud="message" className="message" aria-live="polite">
          <span data-hud="message-big" />
          <small data-hud="message-small" />
        </div>
        <div data-hud="back" className="back" />
        <div className="health">
          <div data-hud="powers" className="powers" />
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
        <p>{mode ? 'The match is running.' : 'The match waits for you.'}</p>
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
          <h2>{mode ? 'Menu' : 'Paused'}</h2>
          {mode && <p>The match goes on without you.</p>}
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
            {room && (
              <button className="button light" onClick={() => void copyInvite()}>
                {copied ? 'Link copied' : 'Copy invite link'}
              </button>
            )}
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
          {mode && (
            <p className="points" role="status">
              {pointsText(news, room !== '', accountName() !== '')}
            </p>
          )}
          <div className="row">
            {mode ? (
              <p>The next match starts in a moment.</p>
            ) : (
              <button className="button" autoFocus onClick={() => game.current?.restart()}>
                Play again
              </button>
            )}
            <Link className="button light" href={lobby}>
              Leave
            </Link>
          </div>
        </section>
      )}
    </main>
  );
}
