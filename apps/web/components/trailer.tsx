'use client';
import { useEffect, useRef, useState } from 'react';

const BIG = '/media/trailer.mp4';
const SMALL = '/media/trailer-720.mp4';
const PATIENCE = 4000; // milliseconds to wait for the big film
type Net = { saveData?: boolean; effectiveType?: string };
function pickFilm() {
  const net = (navigator as Navigator & { connection?: Net }).connection;
  const slow = net?.saveData || (net?.effectiveType ?? '4g') !== '4g';
  return slow || innerWidth * devicePixelRatio < 1300 ? SMALL : BIG;
}

/** The film behind the title. It stays still for people who ask for less movement. */
export function Trailer() {
  const video = useRef<HTMLVideoElement>(null),
    [film, setFilm] = useState<string>(),
    [playing, setPlaying] = useState(false);
  useEffect(() => setFilm(pickFilm()), []);
  useEffect(() => {
    const v = video.current;
    if (!film || !v || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // the picture stays until enough has loaded to play without stopping
    const play = () => void v.play().catch(() => {});
    if (v.readyState === HTMLMediaElement.HAVE_ENOUGH_DATA) return play();
    v.addEventListener('canplaythrough', play, { once: true });
    const tooSlow = setTimeout(() => v.paused && v.currentTime === 0 && setFilm(SMALL), PATIENCE);
    return () => {
      clearTimeout(tooSlow);
      v.removeEventListener('canplaythrough', play);
    };
  }, [film]);
  /** The internet is too slow for the big film when it stops before all of it has loaded */
  const stopped = () => {
    const v = video.current!;
    const loaded = v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0;
    if (v.currentTime > 0 && loaded < v.duration - 0.5) setFilm(SMALL);
  };
  const toggle = () => {
    const v = video.current;
    if (v) void (v.paused ? v.play() : v.pause());
  };
  return (
    <>
      <video
        ref={video}
        className="film"
        src={film}
        poster="/media/poster.jpg"
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
        onWaiting={stopped}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button type="button" className="pause" onClick={toggle}>
        {playing ? 'Pause film' : 'Play film'}
      </button>
    </>
  );
}
