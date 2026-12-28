'use client';
import { useEffect, useRef, useState } from 'react';

/** The film behind the title. It stays still for people who ask for less movement. */
export function Trailer() {
  const video = useRef<HTMLVideoElement>(null),
    [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.current?.play().catch(() => {});
  }, []);
  const toggle = () => {
    const v = video.current;
    if (v) void (v.paused ? v.play() : v.pause());
  };
  return (
    <>
      <video
        ref={video}
        className="film"
        src="/media/trailer.mp4"
        poster="/media/poster.jpg"
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button type="button" className="pause" onClick={toggle}>
        {playing ? 'Pause film' : 'Play film'}
      </button>
    </>
  );
}
