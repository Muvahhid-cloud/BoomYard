import { FIGHTERS, GUNS, POWERS, POWER_IDS, type GunId } from '@boomyard/core';
import Link from 'next/link';
import { Pixel } from '@/components/pixel';
import { Trailer } from '@/components/trailer';

const CONTROLS = [
  ['Move', 'W A S D'],
  ['Aim and fire', 'Mouse, left click'],
  ['Jump', 'Space'],
  ['Dash', 'Shift'],
  ['Rocket jump', 'Jump, then fire at your feet'],
  ['Hearts', 'Walk into one to heal'],
  ['Red barrels', 'Shoot one near a rival'],
  ['New guns', 'Run to the coloured light'],
  ['Jetpack', 'Hold jump to fly'],
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <Trailer />
        <div className="hero-text">
          <h1>
            BOOM
            <br />
            YARD
          </h1>
          <p>Rockets only. Guns fall from the sky. Anything you hit falls apart.</p>
          <div className="row">
            <Link className="button" href="/play">
              Play now
            </Link>
            <a className="button light" href="#guns">
              See the guns
            </a>
          </div>
        </div>
      </section>

      <section className="cast">
        <h2>Five fighters, twenty outfits</h2>
        <ul>
          {FIGHTERS.map((f) => (
            <li key={f.id} style={{ '--c': f.color } as React.CSSProperties}>
              <h3>{f.name}</h3>
              <div>
                {f.skins.map((skin, i) => (
                  <Link key={skin} href={`/play?fighter=${f.id}&skin=${i}`} aria-label={`Play as ${f.name}, ${skin}`}>
                    <Pixel name={`${f.id}-${i}`} />
                    <span>{skin}</span>
                  </Link>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="guns" id="guns">
        <h2>Six ways to ruin a wall</h2>
        <ul>
          {(Object.keys(GUNS) as GunId[]).map((id) => (
            <li key={id}>
              <Pixel name={id} width={84} height={52} />
              <h3>{GUNS[id].name}</h3>
              <p>{GUNS[id].text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="guns extras" id="extras">
        <h2>And four unfair ones</h2>
        <ul>
          {POWER_IDS.map((id) => (
            <li key={id}>
              <Pixel name={id} width={52} height={52} />
              <h3>{POWERS[id].name}</h3>
              <p>{POWERS[id].text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="how">
        <h2>Grab, aim, boom</h2>
        <dl>
          {CONTROLS.map(([name, how]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{how}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="end">
        <div>
          <h2>Five in, one wins</h2>
          <p>
            First to ten knockouts, or the best score after three minutes. Near the end, the arena falls away from the
            edge.
          </p>
        </div>
        <Link className="button dark" href="/play">
          Pick a fighter
        </Link>
      </section>
    </>
  );
}
