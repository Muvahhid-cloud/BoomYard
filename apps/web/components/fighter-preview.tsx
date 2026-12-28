'use client';
import { FIGHTERS, type FighterId } from '@boomyard/core';
import { useEffect, useRef, useState } from 'react';
import type { Showcase } from '@/game/showcase';
import { Pixel } from './pixel';

/** Your fighter in 3D. The pixel picture stays until the 3D is ready, or for good when 3D does not work. */
export function FighterPreview({ fighter, skin }: { fighter: FighterId; skin: number }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [showcase, setShowcase] = useState<Showcase | null>(null);
  const { name, skins } = FIGHTERS.find((f) => f.id === fighter)!;

  useEffect(() => {
    let gone = false,
      made: Showcase | null = null;
    import('@/game/showcase')
      .then(({ Showcase }) => {
        if (!gone && canvas.current) setShowcase((made = new Showcase(canvas.current)));
      })
      .catch(() => {}); // no 3D here: the picture is enough
    return () => {
      gone = true;
      made?.dispose();
      setShowcase(null);
    };
  }, []);
  useEffect(() => showcase?.show(fighter, skin), [showcase, fighter, skin]);

  return (
    <div className="preview" role="img" aria-label={`${name} wearing ${skins[skin]}`}>
      {!showcase && <Pixel name={`${fighter}-${skin}`} />}
      <canvas ref={canvas} />
    </div>
  );
}
