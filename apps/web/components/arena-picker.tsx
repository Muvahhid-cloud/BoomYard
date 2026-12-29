'use client';
import { ARENAS, type ArenaChoice } from '@boomyard/core';

const PLACES = [{ id: 'random', name: 'Surprise me', text: 'A new one for every match' }, ...ARENAS] as const;

/** The chosen arena fills the whole width, and the others wait in a row under it. */
export function ArenaPicker({ arena, choose }: { arena: ArenaChoice; choose(arena: ArenaChoice): void }) {
  const place = PLACES.find((p) => p.id === arena)!;
  return (
    <section className="stage" aria-labelledby="stage-title">
      {/* the small picture is there at once, and the big one covers it when it has loaded */}
      <div className="stage-picture" key={arena} style={{ backgroundImage: `url(/media/arena-${arena}.jpg)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/media/arena-${arena}-big.webp`} alt="" width={1920} height={1080} loading="lazy" />
      </div>
      <h2 id="stage-title">Choose your arena</h2>
      <p className="stage-name" role="status">
        <strong>{place.name}</strong>
        <span>{place.text}</span>
      </p>
      <div className="places" role="radiogroup" aria-labelledby="stage-title">
        {PLACES.map(({ id, name }) => (
          <label key={id}>
            <input type="radio" name="arena" checked={id === arena} onChange={() => choose(id)} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/media/arena-${id}.jpg`} alt="" width={480} height={270} />
            <span>{name}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
